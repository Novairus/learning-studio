"""
Graph validation service.
Validates the course graph for structural issues.

Rules:
- All blocks have a question at the end.
- Only 2 block types: content and remedial.
- A block with no next connections is a terminal block (valid end of path).
"""
import uuid
from app.models.models import LearningBlock
from app.schemas.schemas import ValidationIssue


def validate_course_graph(
    blocks: list[LearningBlock],
    root_block_id: uuid.UUID | None
) -> list[ValidationIssue]:
    issues: list[ValidationIssue] = []
    block_map = {b.id: b for b in blocks}
    block_ids = set(block_map.keys())

    # 1. No root block
    if not root_block_id:
        issues.append(ValidationIssue(severity="error", message="No hay bloque inicial definido."))
    elif root_block_id not in block_ids:
        issues.append(ValidationIssue(severity="error", message="El bloque inicial referenciado no existe."))

    # 2. Per-block validations
    for block in blocks:
        bid = block.id

        # Block without video
        if not block.video_asset_id:
            issues.append(ValidationIssue(
                block_id=bid, severity="warning",
                message=f"Bloque '{block.title}' no tiene video asociado."
            ))

        # Question without options
        if not block.options or len(block.options) == 0:
            issues.append(ValidationIssue(
                block_id=bid, severity="error",
                message=f"Bloque '{block.title}' no tiene opciones de respuesta."
            ))
        else:
            has_correct = any(o.is_correct for o in block.options)
            if not has_correct:
                issues.append(ValidationIssue(
                    block_id=bid, severity="error",
                    message=f"Bloque '{block.title}' no tiene ninguna respuesta correcta."
                ))

        # Missing question text
        if not block.question_text:
            issues.append(ValidationIssue(
                block_id=bid, severity="warning",
                message=f"Bloque '{block.title}' no tiene texto de pregunta."
            ))

        # Branching: a block without any next is a terminal (valid).
        # But if it has one branch it should have both.
        has_correct_next = block.correct_next_block_id is not None
        has_incorrect_next = block.incorrect_next_block_id is not None

        if has_correct_next and not has_incorrect_next:
            issues.append(ValidationIssue(
                block_id=bid, severity="error",
                message=f"Bloque '{block.title}' tiene rama correcta pero no rama incorrecta."
            ))
        if has_incorrect_next and not has_correct_next:
            issues.append(ValidationIssue(
                block_id=bid, severity="error",
                message=f"Bloque '{block.title}' tiene rama incorrecta pero no rama correcta."
            ))

        # Validate references exist
        if block.correct_next_block_id and block.correct_next_block_id not in block_ids:
            issues.append(ValidationIssue(
                block_id=bid, severity="error",
                message=f"Bloque '{block.title}': rama correcta apunta a bloque inexistente."
            ))
        if block.incorrect_next_block_id and block.incorrect_next_block_id not in block_ids:
            issues.append(ValidationIssue(
                block_id=bid, severity="error",
                message=f"Bloque '{block.title}': rama incorrecta apunta a bloque inexistente."
            ))

    # 3. Orphan blocks (not reachable from root)
    if root_block_id and root_block_id in block_ids:
        reachable = set()
        _find_reachable(root_block_id, block_map, reachable)
        for block in blocks:
            if block.id not in reachable:
                issues.append(ValidationIssue(
                    block_id=block.id, severity="warning",
                    message=f"Bloque '{block.title}' no es alcanzable desde el bloque inicial."
                ))

    return issues


def _find_reachable(
    block_id: uuid.UUID,
    block_map: dict[uuid.UUID, LearningBlock],
    visited: set[uuid.UUID]
):
    if block_id in visited or block_id not in block_map:
        return
    visited.add(block_id)
    block = block_map[block_id]
    for next_id in [block.correct_next_block_id, block.incorrect_next_block_id, block.default_next_block_id]:
        if next_id:
            _find_reachable(next_id, block_map, visited)
