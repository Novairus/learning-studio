import uuid
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload
from app.models.models import LearningBlock, BlockOption


class BlockRepository:
    def __init__(self, db: AsyncSession):
        self.db = db

    async def create(self, **kwargs) -> LearningBlock:
        options_data = kwargs.pop("options", None)
        block = LearningBlock(**kwargs)
        self.db.add(block)
        await self.db.flush()

        if options_data:
            for opt in options_data:
                option = BlockOption(block_id=block.id, **opt)
                self.db.add(option)
            await self.db.flush()

        await self.db.refresh(block)
        # Reload with relationships
        return await self.get_by_id(block.id)

    async def get_by_id(self, block_id: uuid.UUID) -> LearningBlock | None:
        q = (
            select(LearningBlock)
            .options(selectinload(LearningBlock.options), selectinload(LearningBlock.video_asset))
            .where(LearningBlock.id == block_id)
        )
        result = await self.db.execute(q)
        return result.scalar_one_or_none()

    async def list_by_course(self, course_id: uuid.UUID) -> list[LearningBlock]:
        q = (
            select(LearningBlock)
            .options(selectinload(LearningBlock.options), selectinload(LearningBlock.video_asset))
            .where(LearningBlock.course_id == course_id)
            .order_by(LearningBlock.created_at)
        )
        result = await self.db.execute(q)
        return list(result.scalars().all())

    async def update(self, block: LearningBlock, **kwargs) -> LearningBlock:
        for key, value in kwargs.items():
            if value is not None:
                setattr(block, key, value)
        await self.db.flush()
        return await self.get_by_id(block.id)

    async def delete(self, block: LearningBlock):
        await self.db.delete(block)
        await self.db.flush()

    async def batch_update_positions(self, positions: list[dict]):
        for pos in positions:
            block = await self.get_by_id(pos["id"])
            if block:
                block.position_x = pos["position_x"]
                block.position_y = pos["position_y"]
        await self.db.flush()


class OptionRepository:
    def __init__(self, db: AsyncSession):
        self.db = db

    async def create(self, block_id: uuid.UUID, **kwargs) -> BlockOption:
        option = BlockOption(block_id=block_id, **kwargs)
        self.db.add(option)
        await self.db.flush()
        await self.db.refresh(option)
        return option

    async def get_by_id(self, option_id: uuid.UUID) -> BlockOption | None:
        result = await self.db.execute(select(BlockOption).where(BlockOption.id == option_id))
        return result.scalar_one_or_none()

    async def list_by_block(self, block_id: uuid.UUID) -> list[BlockOption]:
        q = select(BlockOption).where(BlockOption.block_id == block_id).order_by(BlockOption.order_index)
        result = await self.db.execute(q)
        return list(result.scalars().all())

    async def update(self, option: BlockOption, **kwargs) -> BlockOption:
        for key, value in kwargs.items():
            if value is not None:
                setattr(option, key, value)
        await self.db.flush()
        await self.db.refresh(option)
        return option

    async def delete(self, option: BlockOption):
        await self.db.delete(option)
        await self.db.flush()
