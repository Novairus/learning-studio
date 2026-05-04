import uuid
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from app.models.models import VideoAsset


class VideoAssetRepository:
    def __init__(self, db: AsyncSession):
        self.db = db

    async def create(self, **kwargs) -> VideoAsset:
        asset = VideoAsset(**kwargs)
        self.db.add(asset)
        await self.db.flush()
        await self.db.refresh(asset)
        return asset

    async def get_by_id(self, asset_id: uuid.UUID) -> VideoAsset | None:
        result = await self.db.execute(select(VideoAsset).where(VideoAsset.id == asset_id))
        return result.scalar_one_or_none()

    async def get_by_provider_id(self, provider_asset_id: str) -> VideoAsset | None:
        result = await self.db.execute(
            select(VideoAsset).where(VideoAsset.provider_asset_id == provider_asset_id)
        )
        return result.scalar_one_or_none()

    async def list_all(self, skip: int = 0, limit: int = 50) -> list[VideoAsset]:
        q = select(VideoAsset).order_by(VideoAsset.created_at.desc()).offset(skip).limit(limit)
        result = await self.db.execute(q)
        return list(result.scalars().all())

    async def update(self, asset: VideoAsset, **kwargs) -> VideoAsset:
        for key, value in kwargs.items():
            if value is not None:
                setattr(asset, key, value)
        await self.db.flush()
        await self.db.refresh(asset)
        return asset

    async def delete(self, asset: VideoAsset):
        await self.db.delete(asset)
        await self.db.flush()
