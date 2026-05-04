import uuid
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.session import get_db
from app.repositories.course_repo import CourseRepository
from app.repositories.block_repo import BlockRepository
from app.services.graph_validator import validate_course_graph
from app.schemas.schemas import (
    CourseGraphPlayback, GraphBlockPlayback, GraphVisualization,
    LearningBlockResponse, BlockOptionResponse, CourseValidation,
    NavigateBlockResponse, PreloadBlock,
)

router = APIRouter(prefix="/courses/{course_id}/graph", tags=["graph"])


# ── Navigate (for playback service) ──────────────────────

def _build_preload(block) -> PreloadBlock | None:
    if not block:
        return None
    return PreloadBlock(
        block_id=block.id,
        playback_url=block.video_asset.playback_url if block.video_asset else None,
        duration_seconds=block.video_asset.duration_seconds if block.video_asset else None,
    )


def _build_navigate_response(block, block_repo_cache: dict) -> NavigateBlockResponse:
    correct = block_repo_cache.get(block.correct_next_block_id)
    incorrect = block_repo_cache.get(block.incorrect_next_block_id)
    default = block_repo_cache.get(block.default_next_block_id)

    return NavigateBlockResponse(
        block_id=block.id,
        title=block.title,
        summary=block.summary,
        block_type=block.block_type,
        playback_url=block.video_asset.playback_url if block.video_asset else None,
        duration_seconds=block.video_asset.duration_seconds if block.video_asset else None,
        has_question=block.has_question,
        question_text=block.question_text,
        is_certification=block.is_certification,
        options=[BlockOptionResponse.model_validate(o) for o in block.options],
        correct_next=_build_preload(correct),
        incorrect_next=_build_preload(incorrect),
        default_next=_build_preload(default),
        is_ending=not block.correct_next_block_id and not block.incorrect_next_block_id and not block.default_next_block_id,
    )


@router.get("/navigate/start", response_model=NavigateBlockResponse)
async def navigate_start(course_id: uuid.UUID, db: AsyncSession = Depends(get_db)):
    """
    Entry point for the playback service.
    Returns the first block + preload info for the next possible blocks.
    """
    course_repo = CourseRepository(db)
    course = await course_repo.get_by_id(course_id)
    if not course:
        raise HTTPException(status_code=404, detail="Curso no encontrado")
    if not course.root_block_id:
        raise HTTPException(status_code=404, detail="El curso no tiene bloque inicial")

    block_repo = BlockRepository(db)
    all_blocks = await block_repo.list_by_course(course_id)
    cache = {b.id: b for b in all_blocks}

    root = cache.get(course.root_block_id)
    if not root:
        raise HTTPException(status_code=404, detail="Bloque inicial no encontrado")

    return _build_navigate_response(root, cache)


@router.get("/navigate/{block_id}", response_model=NavigateBlockResponse)
async def navigate_block(
    course_id: uuid.UUID,
    block_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
):
    """
    Returns a specific block + preload info for its next possible blocks.
    The playback service calls this each time the student advances.
    """
    block_repo = BlockRepository(db)
    all_blocks = await block_repo.list_by_course(course_id)
    cache = {b.id: b for b in all_blocks}

    block = cache.get(block_id)
    if not block:
        raise HTTPException(status_code=404, detail="Bloque no encontrado")

    return _build_navigate_response(block, cache)


@router.get("/playback", response_model=CourseGraphPlayback)
async def get_graph_for_playback(course_id: uuid.UUID, db: AsyncSession = Depends(get_db)):
    """
    Returns the full course graph structure optimized for the playback service.
    This is the main endpoint the external player service consumes.
    """
    course_repo = CourseRepository(db)
    course = await course_repo.get_by_id(course_id)
    if not course:
        raise HTTPException(status_code=404, detail="Curso no encontrado")

    block_repo = BlockRepository(db)
    blocks = await block_repo.list_by_course(course_id)

    playback_blocks = []
    for b in blocks:
        pb = GraphBlockPlayback(
            id=b.id,
            title=b.title,
            summary=b.summary,
            block_type=b.block_type,
            video_asset_id=b.video_asset_id,
            playback_url=b.video_asset.playback_url if b.video_asset else None,
            duration_seconds=b.video_asset.duration_seconds if b.video_asset else None,
            has_question=b.has_question,
            question_text=b.question_text,
            allow_multiple_correct=b.allow_multiple_correct,
            is_certification=b.is_certification,
            correct_next_block_id=b.correct_next_block_id,
            incorrect_next_block_id=b.incorrect_next_block_id,
            default_next_block_id=b.default_next_block_id,
            options=[BlockOptionResponse.model_validate(o) for o in b.options],
        )
        playback_blocks.append(pb)

    return CourseGraphPlayback(
        course_id=course.id,
        title=course.title,
        description=course.description,
        root_block_id=course.root_block_id,
        blocks=playback_blocks,
    )


@router.get("/visualization", response_model=GraphVisualization)
async def get_graph_visualization(course_id: uuid.UUID, db: AsyncSession = Depends(get_db)):
    """
    Returns the graph structure with positions and edges for the visual editor.
    """
    course_repo = CourseRepository(db)
    course = await course_repo.get_by_id(course_id)
    if not course:
        raise HTTPException(status_code=404, detail="Curso no encontrado")

    block_repo = BlockRepository(db)
    blocks = await block_repo.list_by_course(course_id)

    nodes = [LearningBlockResponse.model_validate(b) for b in blocks]

    edges = []
    for b in blocks:
        if b.correct_next_block_id:
            edges.append({
                "id": f"e-{b.id}-correct-{b.correct_next_block_id}",
                "source": str(b.id),
                "target": str(b.correct_next_block_id),
                "type": "correct",
                "label": "Correcto",
            })
        if b.incorrect_next_block_id:
            edges.append({
                "id": f"e-{b.id}-incorrect-{b.incorrect_next_block_id}",
                "source": str(b.id),
                "target": str(b.incorrect_next_block_id),
                "type": "incorrect",
                "label": "Incorrecto",
            })
        if b.default_next_block_id:
            edges.append({
                "id": f"e-{b.id}-default-{b.default_next_block_id}",
                "source": str(b.id),
                "target": str(b.default_next_block_id),
                "type": "default",
                "label": "Continuar",
            })

    return GraphVisualization(course_id=course.id, nodes=nodes, edges=edges)


@router.get("/validate", response_model=CourseValidation)
async def validate_graph(course_id: uuid.UUID, db: AsyncSession = Depends(get_db)):
    """
    Validates the course graph and returns any issues found.
    """
    course_repo = CourseRepository(db)
    course = await course_repo.get_by_id(course_id)
    if not course:
        raise HTTPException(status_code=404, detail="Curso no encontrado")

    block_repo = BlockRepository(db)
    blocks = await block_repo.list_by_course(course_id)

    issues = validate_course_graph(blocks, course.root_block_id)

    return CourseValidation(
        course_id=course.id,
        is_valid=not any(i.severity == "error" for i in issues),
        issues=issues,
    )


@router.get("/root", response_model=LearningBlockResponse | None)
async def get_root_block(course_id: uuid.UUID, db: AsyncSession = Depends(get_db)):
    """Get the root/initial block of the course."""
    course_repo = CourseRepository(db)
    course = await course_repo.get_by_id(course_id)
    if not course:
        raise HTTPException(status_code=404, detail="Curso no encontrado")
    if not course.root_block_id:
        return None
    block_repo = BlockRepository(db)
    return await block_repo.get_by_id(course.root_block_id)
