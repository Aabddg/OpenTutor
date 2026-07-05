"""Pydantic schemas for chat-derived learning gaps."""

from __future__ import annotations

import uuid
from typing import Any, Literal

from pydantic import BaseModel, Field


class LearningGapResponse(BaseModel):
    id: str
    course_id: str
    user_question: str
    gap_summary: str
    answer_anchor: str
    review_mode: str
    gap_type: str
    confidence: float
    status: str
    review_count: int
    mastery_score: float
    next_review_at: str | None = None
    is_due: bool = False
    created_at: str | None = None


class ChatGapStatsResponse(BaseModel):
    total_active: int
    due_count: int
    mastered: int
    pending: int


class ChatGapReviewSessionItem(BaseModel):
    id: str
    gap_summary: str
    user_question: str
    answer_anchor: str
    review_mode: str
    gap_type: str
    next_review_at: str | None = None


class ChatGapReviewSessionResponse(BaseModel):
    course_id: str
    items: list[ChatGapReviewSessionItem]
    due_count: int


class DynamicQuizPayload(BaseModel):
    question_type: str
    question: str
    options: dict[str, str] | list[Any] | None = None
    correct_answer: str


class ChatGapReviewRequest(BaseModel):
    review_type: Literal["flashcard", "dynamic_quiz", "feynman"] = "flashcard"
    rating: int | None = Field(None, ge=1, le=4, description="FSRS rating for flashcard mode")
    user_answer: str | None = None
    correct_answer: str | None = None
    explanation: str | None = None


class ChatGapReviewResult(BaseModel):
    gap_id: str
    success: bool
    feedback: str | None = None
    next_review_at: str | None = None
    status: str
    mastery_score: float


class ChatGapPatchRequest(BaseModel):
    status: Literal["active", "dismissed", "mastered"] | None = None
