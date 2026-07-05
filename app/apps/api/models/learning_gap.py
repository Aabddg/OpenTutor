"""Learning gaps captured from chat — schedulable review items."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Optional

from sqlalchemy import DateTime, Float, ForeignKey, Index, Integer, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column

from database import Base
from models.compat import CompatJSONB, CompatUUID


class LearningGap(Base):
    """A knowledge gap discovered during tutoring chat, with FSRS scheduling."""

    __tablename__ = "learning_gaps"

    id: Mapped[uuid.UUID] = mapped_column(CompatUUID, primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(
        CompatUUID, ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    course_id: Mapped[uuid.UUID] = mapped_column(
        CompatUUID, ForeignKey("courses.id", ondelete="CASCADE"), index=True
    )
    source_message_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        CompatUUID, ForeignKey("chat_message_logs.id", ondelete="SET NULL"), nullable=True
    )
    content_node_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        CompatUUID, ForeignKey("course_content_tree.id", ondelete="SET NULL"), nullable=True
    )

    user_question: Mapped[str] = mapped_column(Text)
    gap_summary: Mapped[str] = mapped_column(Text)
    answer_anchor: Mapped[str] = mapped_column(Text)

    review_mode: Mapped[str] = mapped_column(String(20), default="flashcard")
    gap_type: Mapped[str] = mapped_column(String(30), default="conceptual")
    confidence: Mapped[float] = mapped_column(Float, default=0.5)
    status: Mapped[str] = mapped_column(String(20), default="active")
    # status: pending | active | mastered | dismissed

    review_count: Mapped[int] = mapped_column(Integer, default=0)
    mastery_score: Mapped[float] = mapped_column(Float, default=0.0)

    # FSRS (aligned with LearningProgress)
    next_review_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    ease_factor: Mapped[float] = mapped_column(Float, default=2.5)
    interval_days: Mapped[int] = mapped_column(Integer, default=0)
    fsrs_difficulty: Mapped[float] = mapped_column(Float, default=5.0)
    fsrs_stability: Mapped[float] = mapped_column(Float, default=0.0)
    fsrs_reps: Mapped[int] = mapped_column(Integer, default=0)
    fsrs_lapses: Mapped[int] = mapped_column(Integer, default=0)
    fsrs_state: Mapped[str] = mapped_column(String(20), default="new")
    last_reviewed_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)

    metadata_json: Mapped[Optional[dict]] = mapped_column(CompatJSONB, nullable=True)

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    __table_args__ = (
        Index("ix_learning_gaps_user_course_status", "user_id", "course_id", "status"),
        Index("ix_learning_gaps_next_review", "user_id", "next_review_at"),
    )
