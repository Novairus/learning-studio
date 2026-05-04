"""Tests for graph validation service."""
import uuid
import pytest
from unittest.mock import MagicMock
from app.services.graph_validator import validate_course_graph
from app.models.models import BlockType


def _make_block(**kwargs):
    block = MagicMock()
    block.id = kwargs.get("id", uuid.uuid4())
    block.title = kwargs.get("title", "Test Block")
    block.block_type = kwargs.get("block_type", BlockType.content)
    block.video_asset_id = kwargs.get("video_asset_id", uuid.uuid4())
    block.has_question = kwargs.get("has_question", True)
    block.question_text = kwargs.get("question_text", "¿Pregunta?")
    block.options = kwargs.get("options", [])
    block.is_certification = kwargs.get("is_certification", False)
    block.correct_next_block_id = kwargs.get("correct_next_block_id", None)
    block.incorrect_next_block_id = kwargs.get("incorrect_next_block_id", None)
    block.default_next_block_id = kwargs.get("default_next_block_id", None)
    return block


def _make_option(is_correct=False):
    opt = MagicMock()
    opt.is_correct = is_correct
    return opt


def test_no_root_block():
    blocks = [_make_block()]
    issues = validate_course_graph(blocks, None)
    assert any("bloque inicial" in i.message.lower() for i in issues)


def test_block_without_options():
    bid = uuid.uuid4()
    block = _make_block(id=bid, options=[])
    issues = validate_course_graph([block], bid)
    assert any("opciones" in i.message.lower() for i in issues)


def test_block_without_correct_answer():
    bid = uuid.uuid4()
    block = _make_block(id=bid, options=[_make_option(False), _make_option(False)])
    issues = validate_course_graph([block], bid)
    assert any("correcta" in i.message.lower() for i in issues)


def test_mismatched_branches():
    bid = uuid.uuid4()
    other = uuid.uuid4()
    block = _make_block(
        id=bid, options=[_make_option(True)],
        correct_next_block_id=other,
        incorrect_next_block_id=None,
    )
    other_block = _make_block(id=other, options=[_make_option(True)])
    issues = validate_course_graph([block, other_block], bid)
    errors = [i for i in issues if i.severity == "error"]
    assert any("incorrecta" in i.message.lower() for i in errors)


def test_orphan_blocks():
    root_id = uuid.uuid4()
    orphan_id = uuid.uuid4()
    root = _make_block(id=root_id, options=[_make_option(True)])
    orphan = _make_block(id=orphan_id, options=[_make_option(True)])
    issues = validate_course_graph([root, orphan], root_id)
    assert any("alcanzable" in i.message.lower() for i in issues)


def test_valid_simple_graph():
    b1 = uuid.uuid4()
    b2 = uuid.uuid4()
    block1 = _make_block(
        id=b1, options=[_make_option(True), _make_option(False)],
        correct_next_block_id=b2, incorrect_next_block_id=b2,
    )
    block2 = _make_block(id=b2, options=[_make_option(True)])
    issues = validate_course_graph([block1, block2], b1)
    errors = [i for i in issues if i.severity == "error"]
    assert len(errors) == 0


def test_terminal_block_no_branches_is_valid():
    """A block with no next connections is a valid terminal."""
    bid = uuid.uuid4()
    block = _make_block(id=bid, options=[_make_option(True)])
    issues = validate_course_graph([block], bid)
    errors = [i for i in issues if i.severity == "error"]
    assert len(errors) == 0
