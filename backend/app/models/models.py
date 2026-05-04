import uuid
from datetime import datetime
from sqlalchemy import (
    String, Text, Integer, Float, Boolean, DateTime, ForeignKey,
    Enum as SAEnum, JSON, Index
)
from sqlalchemy.orm import Mapped, mapped_column, relationship
from sqlalchemy.dialects.postgresql import UUID
from app.db.session import Base
import enum


class CourseStatus(str, enum.Enum):
    draft = "draft"
    published = "published"
    archived = "archived"


class BlockType(str, enum.Enum):
    content = "content"
    remedial = "remedial"


class BlockStatus(str, enum.Enum):
    draft = "draft"
    incomplete = "incomplete"
    complete = "complete"
    error = "error"


# ──────────────────────────────────────────────
# VideoAsset
# ──────────────────────────────────────────────
class VideoAsset(Base):
    __tablename__ = "video_assets"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    provider: Mapped[str] = mapped_column(String(50), default="cloudflare_stream")
    provider_asset_id: Mapped[str] = mapped_column(String(255), unique=True)
    playback_url: Mapped[str | None] = mapped_column(String(1024), nullable=True)
    thumbnail_url: Mapped[str | None] = mapped_column(String(1024), nullable=True)
    duration_seconds: Mapped[float | None] = mapped_column(Float, nullable=True)
    title: Mapped[str | None] = mapped_column(String(255), nullable=True)
    metadata_json: Mapped[dict | None] = mapped_column(JSON, nullable=True, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    blocks: Mapped[list["LearningBlock"]] = relationship(back_populates="video_asset")


# ──────────────────────────────────────────────
# Course
# ──────────────────────────────────────────────
class Course(Base):
    __tablename__ = "courses"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    title: Mapped[str] = mapped_column(String(255))
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    status: Mapped[CourseStatus] = mapped_column(
        SAEnum(CourseStatus, name="course_status"), default=CourseStatus.draft
    )
    root_block_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("learning_blocks.id", use_alter=True), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    blocks: Mapped[list["LearningBlock"]] = relationship(
        back_populates="course",
        foreign_keys="LearningBlock.course_id",
        cascade="all, delete-orphan",
    )


# ──────────────────────────────────────────────
# LearningBlock
# ──────────────────────────────────────────────
class LearningBlock(Base):
    __tablename__ = "learning_blocks"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    course_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("courses.id", ondelete="CASCADE"))
    title: Mapped[str] = mapped_column(String(255), default="Nuevo bloque")
    summary: Mapped[str | None] = mapped_column(Text, nullable=True)
    block_type: Mapped[BlockType] = mapped_column(
        SAEnum(BlockType, name="block_type"), default=BlockType.content
    )
    status: Mapped[BlockStatus] = mapped_column(
        SAEnum(BlockStatus, name="block_status"), default=BlockStatus.draft
    )

    # Video
    video_asset_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("video_assets.id", ondelete="SET NULL"), nullable=True
    )

    # Question (all blocks have a question)
    has_question: Mapped[bool] = mapped_column(Boolean, default=True)
    question_text: Mapped[str | None] = mapped_column(Text, nullable=True)
    allow_multiple_correct: Mapped[bool] = mapped_column(Boolean, default=False)

    # Certification checkpoint
    is_certification: Mapped[bool] = mapped_column(Boolean, default=False)

    # Branching (binary)
    correct_next_block_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("learning_blocks.id", use_alter=True), nullable=True
    )
    incorrect_next_block_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("learning_blocks.id", use_alter=True), nullable=True
    )
    default_next_block_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("learning_blocks.id", use_alter=True), nullable=True
    )

    # Canvas position
    position_x: Mapped[float] = mapped_column(Float, default=0.0)
    position_y: Mapped[float] = mapped_column(Float, default=0.0)

    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    # Relationships
    course: Mapped["Course"] = relationship(back_populates="blocks", foreign_keys=[course_id])
    video_asset: Mapped["VideoAsset | None"] = relationship(back_populates="blocks", lazy="joined")
    options: Mapped[list["BlockOption"]] = relationship(
        back_populates="block", cascade="all, delete-orphan", order_by="BlockOption.order_index"
    )

    __table_args__ = (
        Index("ix_learning_blocks_course_id", "course_id"),
    )


# ──────────────────────────────────────────────
# BlockOption
# ──────────────────────────────────────────────
class BlockOption(Base):
    __tablename__ = "block_options"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    block_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("learning_blocks.id", ondelete="CASCADE")
    )
    label: Mapped[str] = mapped_column(String(500))
    order_index: Mapped[int] = mapped_column(Integer, default=0)
    is_correct: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    block: Mapped["LearningBlock"] = relationship(back_populates="options")

    __table_args__ = (
        Index("ix_block_options_block_id", "block_id"),
    )
