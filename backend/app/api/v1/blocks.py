import uuid
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.session import get_db
from app.repositories.block_repo import BlockRepository, OptionRepository
from app.repositories.course_repo import CourseRepository
from app.schemas.schemas import (
    LearningBlockCreate, LearningBlockUpdate, LearningBlockResponse,
    BlockOptionCreate, BlockOptionUpdate, BlockOptionResponse,
    BatchPositionUpdate,
)
from app.services.ai_summary import generate_insights_from_video_url, AIServiceError

router = APIRouter(prefix="/courses/{course_id}/blocks", tags=["blocks"])


@router.post("", response_model=LearningBlockResponse, status_code=201)
async def create_block(
    course_id: uuid.UUID,
    data: LearningBlockCreate,
    db: AsyncSession = Depends(get_db),
):
    course_repo = CourseRepository(db)
    course = await course_repo.get_by_id(course_id)
    if not course:
        raise HTTPException(status_code=404, detail="Curso no encontrado")

    block_repo = BlockRepository(db)
    payload = data.model_dump()
    options = payload.pop("options", None)
    block = await block_repo.create(
        course_id=course_id,
        **(payload),
        options=[o.model_dump() for o in data.options] if data.options else None,
    )

    # Auto-set as root if first block
    if not course.root_block_id:
        await course_repo.update(course, root_block_id=block.id)

    return block


@router.get("", response_model=list[LearningBlockResponse])
async def list_blocks(course_id: uuid.UUID, db: AsyncSession = Depends(get_db)):
    block_repo = BlockRepository(db)
    return await block_repo.list_by_course(course_id)


@router.get("/{block_id}", response_model=LearningBlockResponse)
async def get_block(course_id: uuid.UUID, block_id: uuid.UUID, db: AsyncSession = Depends(get_db)):
    block_repo = BlockRepository(db)
    block = await block_repo.get_by_id(block_id)
    if not block or block.course_id != course_id:
        raise HTTPException(status_code=404, detail="Bloque no encontrado")
    return block


@router.patch("/{block_id}", response_model=LearningBlockResponse)
async def update_block(
    course_id: uuid.UUID,
    block_id: uuid.UUID,
    data: LearningBlockUpdate,
    db: AsyncSession = Depends(get_db),
):
    block_repo = BlockRepository(db)
    block = await block_repo.get_by_id(block_id)
    if not block or block.course_id != course_id:
        raise HTTPException(status_code=404, detail="Bloque no encontrado")
    updated = await block_repo.update(block, **data.model_dump(exclude_unset=True))
    return updated


@router.delete("/{block_id}", status_code=204)
async def delete_block(course_id: uuid.UUID, block_id: uuid.UUID, db: AsyncSession = Depends(get_db)):
    block_repo = BlockRepository(db)
    block = await block_repo.get_by_id(block_id)
    if not block or block.course_id != course_id:
        raise HTTPException(status_code=404, detail="Bloque no encontrado")

    # Clear references from other blocks
    all_blocks = await block_repo.list_by_course(course_id)
    for b in all_blocks:
        updates = {}
        if b.correct_next_block_id == block_id:
            updates["correct_next_block_id"] = None
        if b.incorrect_next_block_id == block_id:
            updates["incorrect_next_block_id"] = None
        if b.default_next_block_id == block_id:
            updates["default_next_block_id"] = None
        if updates:
            await block_repo.update(b, **updates)

    # Clear root if needed
    course_repo = CourseRepository(db)
    course = await course_repo.get_by_id(course_id)
    if course and course.root_block_id == block_id:
        await course_repo.update(course, root_block_id=None)

    await block_repo.delete(block)


@router.post("/{block_id}/ai-autocomplete")
async def ai_autocomplete_block(
    course_id: uuid.UUID,
    block_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
):
    """
    Extract audio from the block's video and call the configured AI service
    to obtain title/summary/question suggestions. The frontend decides which
    fields to apply (asking the user before overwriting non-empty fields).
    """
    block_repo = BlockRepository(db)
    block = await block_repo.get_by_id(block_id)
    if not block or block.course_id != course_id:
        raise HTTPException(status_code=404, detail="Bloque no encontrado")

    if not block.video_asset or not block.video_asset.playback_url:
        raise HTTPException(
            status_code=400,
            detail="El bloque no tiene un video asociado con URL de reproducción",
        )

    try:
        ai_response = await generate_insights_from_video_url(
            block.video_asset.playback_url,
        )
    except AIServiceError as e:
        raise HTTPException(status_code=e.status_code, detail=e.message)

    insights = ai_response.get("insights") or {}
    quiz = insights.get("quiz") or {}
    raw_answers = quiz.get("answers") or []
    answers: list[dict] = []
    for a in raw_answers:
        if not isinstance(a, dict):
            continue
        label = a.get("label") or a.get("text") or a.get("answer")
        if not label:
            continue
        answers.append({
            "label": str(label),
            "is_correct": bool(a.get("is_correct", False)),
        })
    return {
        "title": insights.get("title"),
        "summary": insights.get("summary"),
        "question": quiz.get("question"),
        "answers": answers,
    }


@router.put("/positions", status_code=204)
async def batch_update_positions(
    course_id: uuid.UUID,
    data: BatchPositionUpdate,
    db: AsyncSession = Depends(get_db),
):
    block_repo = BlockRepository(db)
    await block_repo.batch_update_positions([p.model_dump() for p in data.positions])


# ── Options ──────────────────────────────────────

@router.post("/{block_id}/options", response_model=BlockOptionResponse, status_code=201)
async def create_option(
    course_id: uuid.UUID,
    block_id: uuid.UUID,
    data: BlockOptionCreate,
    db: AsyncSession = Depends(get_db),
):
    block_repo = BlockRepository(db)
    block = await block_repo.get_by_id(block_id)
    if not block or block.course_id != course_id:
        raise HTTPException(status_code=404, detail="Bloque no encontrado")
    opt_repo = OptionRepository(db)
    return await opt_repo.create(block_id=block_id, **data.model_dump())


@router.patch("/{block_id}/options/{option_id}", response_model=BlockOptionResponse)
async def update_option(
    course_id: uuid.UUID,
    block_id: uuid.UUID,
    option_id: uuid.UUID,
    data: BlockOptionUpdate,
    db: AsyncSession = Depends(get_db),
):
    opt_repo = OptionRepository(db)
    option = await opt_repo.get_by_id(option_id)
    if not option or option.block_id != block_id:
        raise HTTPException(status_code=404, detail="Opción no encontrada")
    return await opt_repo.update(option, **data.model_dump(exclude_unset=True))


@router.delete("/{block_id}/options/{option_id}", status_code=204)
async def delete_option(
    course_id: uuid.UUID,
    block_id: uuid.UUID,
    option_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
):
    opt_repo = OptionRepository(db)
    option = await opt_repo.get_by_id(option_id)
    if not option or option.block_id != block_id:
        raise HTTPException(status_code=404, detail="Opción no encontrada")
    await opt_repo.delete(option)
