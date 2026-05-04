from __future__ import annotations
import uuid
from datetime import datetime
from pydantic import BaseModel, Field
from typing import Optional
from app.models.models import CourseStatus, BlockType, BlockStatus


# ──────────────────────────────────────────────
# VideoAsset
# ──────────────────────────────────────────────
class VideoAssetCreate(BaseModel):
    provider_asset_id: str
    playback_url: Optional[str] = None
    thumbnail_url: Optional[str] = None
    duration_seconds: Optional[float] = None
    title: Optional[str] = None
    metadata_json: Optional[dict] = None


class VideoAssetResponse(BaseModel):
    id: uuid.UUID
    provider: str
    provider_asset_id: str
    playback_url: Optional[str]
    thumbnail_url: Optional[str]
    duration_seconds: Optional[float]
    title: Optional[str]
    metadata_json: Optional[dict]
    created_at: datetime

    class Config:
        from_attributes = True


# ──────────────────────────────────────────────
# BlockOption
# ──────────────────────────────────────────────
class BlockOptionCreate(BaseModel):
    label: str = Field(max_length=500)
    order_index: int = 0
    is_correct: bool = False


class BlockOptionUpdate(BaseModel):
    label: Optional[str] = None
    order_index: Optional[int] = None
    is_correct: Optional[bool] = None


class BlockOptionResponse(BaseModel):
    id: uuid.UUID
    block_id: uuid.UUID
    label: str
    order_index: int
    is_correct: bool

    class Config:
        from_attributes = True


# ──────────────────────────────────────────────
# LearningBlock
# ──────────────────────────────────────────────
class LearningBlockCreate(BaseModel):
    title: str = Field(default="Nuevo bloque", max_length=255)
    summary: Optional[str] = None
    block_type: BlockType = BlockType.content
    video_asset_id: Optional[uuid.UUID] = None
    has_question: bool = True
    question_text: Optional[str] = None
    allow_multiple_correct: bool = False
    is_certification: bool = False
    correct_next_block_id: Optional[uuid.UUID] = None
    incorrect_next_block_id: Optional[uuid.UUID] = None
    default_next_block_id: Optional[uuid.UUID] = None
    position_x: float = 0.0
    position_y: float = 0.0
    options: Optional[list[BlockOptionCreate]] = None


class LearningBlockUpdate(BaseModel):
    title: Optional[str] = None
    summary: Optional[str] = None
    block_type: Optional[BlockType] = None
    video_asset_id: Optional[uuid.UUID] = None
    has_question: Optional[bool] = None
    question_text: Optional[str] = None
    allow_multiple_correct: Optional[bool] = None
    is_certification: Optional[bool] = None
    correct_next_block_id: Optional[uuid.UUID] = None
    incorrect_next_block_id: Optional[uuid.UUID] = None
    default_next_block_id: Optional[uuid.UUID] = None
    position_x: Optional[float] = None
    position_y: Optional[float] = None


class LearningBlockResponse(BaseModel):
    id: uuid.UUID
    course_id: uuid.UUID
    title: str
    summary: Optional[str]
    block_type: BlockType
    status: BlockStatus
    video_asset_id: Optional[uuid.UUID]
    video_asset: Optional[VideoAssetResponse] = None
    has_question: bool
    question_text: Optional[str]
    allow_multiple_correct: bool
    is_certification: bool
    correct_next_block_id: Optional[uuid.UUID]
    incorrect_next_block_id: Optional[uuid.UUID]
    default_next_block_id: Optional[uuid.UUID]
    position_x: float
    position_y: float
    options: list[BlockOptionResponse] = []
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True


class BlockPositionUpdate(BaseModel):
    id: uuid.UUID
    position_x: float
    position_y: float


class BatchPositionUpdate(BaseModel):
    positions: list[BlockPositionUpdate]


# ──────────────────────────────────────────────
# Course
# ──────────────────────────────────────────────
class CourseCreate(BaseModel):
    title: str = Field(max_length=255)
    description: Optional[str] = None


class CourseUpdate(BaseModel):
    title: Optional[str] = None
    description: Optional[str] = None
    status: Optional[CourseStatus] = None
    root_block_id: Optional[uuid.UUID] = None


class CourseResponse(BaseModel):
    id: uuid.UUID
    title: str
    description: Optional[str]
    status: CourseStatus
    root_block_id: Optional[uuid.UUID]
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True


class CourseListResponse(BaseModel):
    courses: list[CourseResponse]
    total: int


# ──────────────────────────────────────────────
# Graph (for playback service consumption)
# ──────────────────────────────────────────────
class GraphBlockPlayback(BaseModel):
    id: uuid.UUID
    title: str
    summary: Optional[str]
    block_type: BlockType
    video_asset_id: Optional[uuid.UUID]
    playback_url: Optional[str]
    duration_seconds: Optional[float]
    has_question: bool
    question_text: Optional[str]
    allow_multiple_correct: bool
    is_certification: bool
    correct_next_block_id: Optional[uuid.UUID]
    incorrect_next_block_id: Optional[uuid.UUID]
    default_next_block_id: Optional[uuid.UUID]
    options: list[BlockOptionResponse] = []


class CourseGraphPlayback(BaseModel):
    course_id: uuid.UUID
    title: str
    description: Optional[str]
    root_block_id: Optional[uuid.UUID]
    blocks: list[GraphBlockPlayback]


class GraphVisualization(BaseModel):
    course_id: uuid.UUID
    nodes: list[LearningBlockResponse]
    edges: list[dict]


# ──────────────────────────────────────────────
# Validation results
# ──────────────────────────────────────────────
class ValidationIssue(BaseModel):
    block_id: Optional[uuid.UUID] = None
    severity: str  # "error" | "warning"
    message: str


class CourseValidation(BaseModel):
    course_id: uuid.UUID
    is_valid: bool
    issues: list[ValidationIssue]


# ──────────────────────────────────────────────
# Video upload
# ──────────────────────────────────────────────
class RequestUploadRequest(BaseModel):
    filename: str = Field(max_length=255)
    max_duration_seconds: int = Field(default=3600, ge=1, le=21600)


class RequestUploadResponse(BaseModel):
    uid: str
    upload_url: str


class ConfirmUploadResponse(BaseModel):
    video_asset: VideoAssetResponse
    ready_to_stream: bool


# ──────────────────────────────────────────────
# Navigate (playback service consumption)
# ──────────────────────────────────────────────
class PreloadBlock(BaseModel):
    """Minimal info to preload a video before the student reaches it."""
    block_id: uuid.UUID
    playback_url: Optional[str]
    duration_seconds: Optional[float]


class NavigateBlockResponse(BaseModel):
    """
    Single block with everything the player needs:
    - Current block to play
    - Next blocks to preload
    """
    block_id: uuid.UUID
    title: str
    summary: Optional[str]
    block_type: BlockType
    playback_url: Optional[str]
    duration_seconds: Optional[float]
    has_question: bool
    question_text: Optional[str]
    is_certification: bool
    options: list[BlockOptionResponse] = []
    # What to preload
    correct_next: Optional[PreloadBlock] = None
    incorrect_next: Optional[PreloadBlock] = None
    default_next: Optional[PreloadBlock] = None
    is_ending: bool = False
