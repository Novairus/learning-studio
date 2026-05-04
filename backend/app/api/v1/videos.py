import uuid
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.session import get_db
from app.repositories.video_repo import VideoAssetRepository
from app.services.video_provider import get_video_provider
from app.schemas.schemas import (
    VideoAssetCreate, VideoAssetResponse,
    RequestUploadRequest, RequestUploadResponse, ConfirmUploadResponse,
)
from app.core.logging import logger

router = APIRouter(prefix="/videos", tags=["videos"])


# ── Upload flow ──────────────────────────────────────────
#
# 1. Frontend calls POST /videos/request-upload  → gets {uid, upload_url}
# 2. Frontend uploads the file DIRECTLY to upload_url (Cloudflare)
# 3. Frontend calls POST /videos/{uid}/confirm   → backend fetches metadata
#    from Cloudflare, saves VideoAsset to DB, returns it
# 4. Frontend associates the VideoAsset with a block via PATCH block
#
# This way NO video data passes through our backend.
# ─────────────────────────────────────────────────────────


@router.post("/request-upload", response_model=RequestUploadResponse)
async def request_upload(data: RequestUploadRequest):
    """
    Step 1: Backend asks Cloudflare for a one-time direct upload URL.
    The frontend will POST the video file directly to this URL.
    """
    provider = get_video_provider()
    try:
        result = await provider.request_direct_upload(
            max_duration_seconds=data.max_duration_seconds,
            meta_name=data.filename,
        )
    except RuntimeError as e:
        raise HTTPException(status_code=503, detail=str(e))
    except Exception as e:
        logger.error("request_upload_error", error=str(e))
        raise HTTPException(status_code=502, detail="Error al solicitar URL de upload a Cloudflare")

    return RequestUploadResponse(uid=result.uid, upload_url=result.upload_url)


@router.post("/{provider_uid}/confirm", response_model=ConfirmUploadResponse)
async def confirm_upload(provider_uid: str, db: AsyncSession = Depends(get_db)):
    """
    Step 3: After the frontend finishes uploading to Cloudflare,
    it calls this endpoint. We fetch the video details from Cloudflare
    and register the asset in our database.
    """
    repo = VideoAssetRepository(db)

    # Check if already registered
    existing = await repo.get_by_provider_id(provider_uid)
    if existing:
        return ConfirmUploadResponse(
            video_asset=VideoAssetResponse.model_validate(existing),
            ready_to_stream=existing.metadata_json.get("ready_to_stream", False)
            if existing.metadata_json else False,
        )

    # Fetch details from Cloudflare
    provider = get_video_provider()
    video_data = await provider.get_video(provider_uid)
    if not video_data:
        raise HTTPException(
            status_code=404,
            detail="Video no encontrado en Cloudflare. Es posible que aún se esté procesando."
        )

    # Save to our DB
    asset = await repo.create(
        provider="cloudflare_stream",
        provider_asset_id=video_data["provider_asset_id"],
        playback_url=video_data.get("playback_url"),
        thumbnail_url=video_data.get("thumbnail_url"),
        duration_seconds=video_data.get("duration_seconds"),
        title=video_data.get("title"),
        metadata_json=video_data.get("metadata_json"),
    )

    return ConfirmUploadResponse(
        video_asset=VideoAssetResponse.model_validate(asset),
        ready_to_stream=video_data.get("ready_to_stream", False),
    )


@router.get("/{provider_uid}/status")
async def check_video_status(provider_uid: str, db: AsyncSession = Depends(get_db)):
    """
    Poll endpoint: frontend can call this to check if a recently uploaded
    video is ready to stream. Also updates the local DB record if metadata changed.
    """
    provider = get_video_provider()
    video_data = await provider.get_video(provider_uid)
    if not video_data:
        raise HTTPException(status_code=404, detail="Video no encontrado en Cloudflare")

    ready = video_data.get("ready_to_stream", False)

    # Update local DB if we have a record
    repo = VideoAssetRepository(db)
    existing = await repo.get_by_provider_id(provider_uid)
    if existing:
        await repo.update(
            existing,
            playback_url=video_data.get("playback_url"),
            thumbnail_url=video_data.get("thumbnail_url"),
            duration_seconds=video_data.get("duration_seconds"),
            metadata_json=video_data.get("metadata_json"),
        )

    return {
        "provider_asset_id": provider_uid,
        "ready_to_stream": ready,
        "duration_seconds": video_data.get("duration_seconds"),
        "playback_url": video_data.get("playback_url"),
        "thumbnail_url": video_data.get("thumbnail_url"),
    }


# ── CRUD ─────────────────────────────────────────────────

@router.get("", response_model=list[VideoAssetResponse])
async def list_video_assets(skip: int = 0, limit: int = 50, db: AsyncSession = Depends(get_db)):
    """List locally registered video assets."""
    repo = VideoAssetRepository(db)
    return await repo.list_all(skip=skip, limit=limit)


@router.get("/{asset_id}", response_model=VideoAssetResponse)
async def get_video_asset(asset_id: uuid.UUID, db: AsyncSession = Depends(get_db)):
    repo = VideoAssetRepository(db)
    asset = await repo.get_by_id(asset_id)
    if not asset:
        raise HTTPException(status_code=404, detail="Video asset no encontrado")
    return asset


@router.post("", response_model=VideoAssetResponse, status_code=201)
async def register_video_asset(data: VideoAssetCreate, db: AsyncSession = Depends(get_db)):
    """Manually register a video asset (for assets already in Cloudflare)."""
    repo = VideoAssetRepository(db)
    existing = await repo.get_by_provider_id(data.provider_asset_id)
    if existing:
        raise HTTPException(status_code=409, detail="Video asset ya registrado")
    return await repo.create(**data.model_dump())


# ── Provider utilities ───────────────────────────────────

@router.get("/provider/list")
async def list_provider_videos(limit: int = 50):
    """List videos from Cloudflare Stream."""
    provider = get_video_provider()
    return await provider.list_videos(limit=limit)


@router.post("/sync-from-provider")
async def sync_from_provider(db: AsyncSession = Depends(get_db)):
    """Pull all videos from Cloudflare and register any not yet in the local DB."""
    provider = get_video_provider()
    repo = VideoAssetRepository(db)
    remote_videos = await provider.list_videos(limit=100)

    synced = 0
    for v in remote_videos:
        existing = await repo.get_by_provider_id(v["provider_asset_id"])
        if not existing:
            await repo.create(**{k: v[k] for k in [
                "provider_asset_id", "playback_url", "thumbnail_url",
                "duration_seconds", "title", "metadata_json",
            ] if k in v})
            synced += 1

    return {"synced": synced, "total_remote": len(remote_videos)}
