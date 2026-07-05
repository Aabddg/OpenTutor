"""Planning helpers for quiz generation (counts, minimum quality thresholds)."""

from __future__ import annotations

from services.quiz_pipeline.types import EvidenceBundle, QuizGenerationRequest

SHORT_CONTENT_THRESHOLD = 500
MIN_VALID_QUESTIONS_SHORT = 1
MIN_VALID_QUESTIONS_DEFAULT = 2
MAX_NODE_ERRORS = 5


def minimum_valid_questions(content: str) -> int:
    if len(content.strip()) <= SHORT_CONTENT_THRESHOLD:
        return MIN_VALID_QUESTIONS_SHORT
    return MIN_VALID_QUESTIONS_DEFAULT


def should_run_critic(request: QuizGenerationRequest) -> bool:
    return request.scope in ("chapter", "topic")


def should_run_grounder(request: QuizGenerationRequest) -> bool:
    return request.scope in ("chapter", "topic")


def target_question_count(request: QuizGenerationRequest, evidence: EvidenceBundle) -> int | None:
    if request.max_questions is not None:
        return request.max_questions
    if request.count is not None:
        return request.count
    if request.scope == "chapter":
        return 8
    return None
