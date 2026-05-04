"""
Video provider abstraction layer.
Decouples the system from any specific video hosting provider.
"""
from abc import ABC, abstractmethod
from typing import Optional
import httpx
from app.core.config import get_settings
from app.core.logging import logger


class UploadResult:
    """Result of requesting a direct upload URL."""
    def __init__(self, uid: str, upload_url: str):
        self.uid = uid
        self.upload_url = upload_url


class VideoProvider(ABC):
    @abstractmethod
    async def list_videos(self, limit: int = 50) -> list[dict]:
        ...

    @abstractmethod
    async def get_video(self, video_id: str) -> Optional[dict]:
        ...

    @abstractmethod
    async def request_direct_upload(
        self,
        max_duration_seconds: int = 3600,
        creator: str | None = None,
        meta_name: str | None = None,
    ) -> UploadResult:
        """
        Request a one-time direct upload URL.
        The frontend uploads the file directly to this URL — no video data
        passes through our backend.
        """
        ...


class CloudflareStreamProvider(VideoProvider):
    def __init__(self):
        settings = get_settings()
        self.account_id = settings.cloudflare_account_id
        self.api_token = settings.cloudflare_stream_api_token
        self.subdomain = settings.cloudflare_stream_customer_subdomain
        self.base_url = f"https://api.cloudflare.com/client/v4/accounts/{self.account_id}/stream"
        self.headers = {
            "Authorization": f"Bearer {self.api_token}",
            "Content-Type": "application/json",
        }

    def _is_configured(self) -> bool:
        return bool(self.account_id and self.api_token)

    # ── Upload ────────────────────────────────────────────

    async def request_direct_upload(
        self,
        max_duration_seconds: int = 3600,
        creator: str | None = None,
        meta_name: str | None = None,
    ) -> UploadResult:
        """
        Calls Cloudflare's Direct Creator Upload endpoint.
        Returns a one-time upload URL that the frontend can POST the file to
        directly (for files <200 MB).
        """
        if not self._is_configured():
            raise RuntimeError(
                "Cloudflare Stream no está configurado. "
                "Definí CLOUDFLARE_ACCOUNT_ID y CLOUDFLARE_STREAM_API_TOKEN."
            )

        body: dict = {
            "maxDurationSeconds": max_duration_seconds,
        }
        if creator:
            body["creator"] = creator
        if meta_name:
            body["meta"] = {"name": meta_name}

        async with httpx.AsyncClient() as client:
            resp = await client.post(
                f"{self.base_url}/direct_upload",
                headers=self.headers,
                json=body,
                timeout=15,
            )
            resp.raise_for_status()
            data = resp.json()

        result = data.get("result", {})
        uid = result.get("uid")
        upload_url = result.get("uploadURL")

        if not uid or not upload_url:
            logger.error("cloudflare_direct_upload_unexpected_response", data=data)
            raise RuntimeError("Cloudflare no devolvió uid/uploadURL")

        logger.info("cloudflare_direct_upload_created", uid=uid)
        return UploadResult(uid=uid, upload_url=upload_url)

    # ── Read ──────────────────────────────────────────────

    async def list_videos(self, limit: int = 50) -> list[dict]:
        if not self._is_configured():
            logger.warning("Cloudflare Stream not configured, returning empty list")
            return []

        try:
            async with httpx.AsyncClient() as client:
                resp = await client.get(
                    self.base_url,
                    headers=self.headers,
                    params={"per_page": limit},
                    timeout=15,
                )
                resp.raise_for_status()
                data = resp.json()
                videos = data.get("result", [])
                return [self._normalize(v) for v in videos]
        except Exception as e:
            logger.error("cloudflare_list_error", error=str(e))
            return []

    async def get_video(self, video_id: str) -> Optional[dict]:
        if not self._is_configured():
            return None

        try:
            async with httpx.AsyncClient() as client:
                resp = await client.get(
                    f"{self.base_url}/{video_id}",
                    headers=self.headers,
                    timeout=15,
                )
                resp.raise_for_status()
                data = resp.json()
                return self._normalize(data.get("result", {}))
        except Exception as e:
            logger.error("cloudflare_get_error", video_id=video_id, error=str(e))
            return None

    # ── Helpers ───────────────────────────────────────────

    def _normalize(self, raw: dict) -> dict:
        uid = raw.get("uid", "")
        playback = raw.get("playback", {})
        thumbnail = raw.get("thumbnail")
        hls = playback.get("hls")
        if not hls and self.subdomain:
            hls = f"https://{self.subdomain}/{uid}/manifest/video.m3u8"
        if not thumbnail and self.subdomain:
            thumbnail = f"https://{self.subdomain}/{uid}/thumbnails/thumbnail.jpg"

        ready = raw.get("readyToStream", False)
        status = raw.get("status", {})

        return {
            "provider_asset_id": uid,
            "playback_url": hls,
            "thumbnail_url": thumbnail,
            "duration_seconds": raw.get("duration"),
            "title": raw.get("meta", {}).get("name", uid),
            "ready_to_stream": ready,
            "metadata_json": {
                "status": status,
                "size": raw.get("size"),
                "created": raw.get("created"),
                "ready_to_stream": ready,
                "playback": playback,
            },
        }


def get_video_provider() -> VideoProvider:
    return CloudflareStreamProvider()
