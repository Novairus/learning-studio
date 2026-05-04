import uuid
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.session import get_db
from app.repositories.course_repo import CourseRepository
from app.schemas.schemas import (
    CourseCreate, CourseUpdate, CourseResponse, CourseListResponse
)

router = APIRouter(prefix="/courses", tags=["courses"])


@router.post("", response_model=CourseResponse, status_code=201)
async def create_course(data: CourseCreate, db: AsyncSession = Depends(get_db)):
    repo = CourseRepository(db)
    course = await repo.create(**data.model_dump())
    return course


@router.get("", response_model=CourseListResponse)
async def list_courses(skip: int = 0, limit: int = 50, db: AsyncSession = Depends(get_db)):
    repo = CourseRepository(db)
    courses, total = await repo.list_all(skip=skip, limit=limit)
    return CourseListResponse(courses=courses, total=total)


@router.get("/{course_id}", response_model=CourseResponse)
async def get_course(course_id: uuid.UUID, db: AsyncSession = Depends(get_db)):
    repo = CourseRepository(db)
    course = await repo.get_by_id(course_id)
    if not course:
        raise HTTPException(status_code=404, detail="Curso no encontrado")
    return course


@router.patch("/{course_id}", response_model=CourseResponse)
async def update_course(course_id: uuid.UUID, data: CourseUpdate, db: AsyncSession = Depends(get_db)):
    repo = CourseRepository(db)
    course = await repo.get_by_id(course_id)
    if not course:
        raise HTTPException(status_code=404, detail="Curso no encontrado")
    updated = await repo.update(course, **data.model_dump(exclude_unset=True))
    return updated


@router.delete("/{course_id}", status_code=204)
async def delete_course(course_id: uuid.UUID, db: AsyncSession = Depends(get_db)):
    repo = CourseRepository(db)
    course = await repo.get_by_id(course_id)
    if not course:
        raise HTTPException(status_code=404, detail="Curso no encontrado")
    await repo.delete(course)
