import uuid
from sqlalchemy import select, func
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload
from app.models.models import Course, LearningBlock


class CourseRepository:
    def __init__(self, db: AsyncSession):
        self.db = db

    async def create(self, **kwargs) -> Course:
        course = Course(**kwargs)
        self.db.add(course)
        await self.db.flush()
        await self.db.refresh(course)
        return course

    async def get_by_id(self, course_id: uuid.UUID) -> Course | None:
        result = await self.db.execute(select(Course).where(Course.id == course_id))
        return result.scalar_one_or_none()

    async def list_all(self, skip: int = 0, limit: int = 50) -> tuple[list[Course], int]:
        count_q = select(func.count()).select_from(Course)
        total = (await self.db.execute(count_q)).scalar() or 0

        q = select(Course).order_by(Course.updated_at.desc()).offset(skip).limit(limit)
        result = await self.db.execute(q)
        return list(result.scalars().all()), total

    async def update(self, course: Course, **kwargs) -> Course:
        for key, value in kwargs.items():
            if value is not None:
                setattr(course, key, value)
        await self.db.flush()
        await self.db.refresh(course)
        return course

    async def delete(self, course: Course):
        await self.db.delete(course)
        await self.db.flush()
