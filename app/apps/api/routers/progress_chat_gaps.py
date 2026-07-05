"""Chat-derived learning gap review endpoints."""

from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from database import get_db
from libs.exceptions import NotFoundError, ValidationError
from models.user import User
from schemas.chat_gap import (
    ChatGapPatchRequest,
    ChatGapReviewRequest,
    ChatGapReviewResult,
    ChatGapReviewSessionItem,
    ChatGapReviewSessionResponse,
    ChatGapStatsResponse,
    DynamicQuizPayload,
    LearningGapResponse,
)
from services.auth.dependency import get_current_user
from services.course_access import get_course_or_404
from services.progress.chat_gaps import (
    feynman_level_to_rating,
    generate_dynamic_quiz_for_gap,
    get_chat_gap_stats,
    get_due_chat_gaps,
    get_learning_gap_or_404,
    grade_dynamic_quiz_answer,
    grade_feynman_explanation,
    list_chat_gaps,
    serialize_learning_gap,
    submit_flashcard_review,
)

router = APIRouter()


@router.get(
    "/courses/{course_id}/chat-gaps",
    response_model=list[LearningGapResponse],
    summary="List chat-derived learning gaps",
)
async def list_course_chat_gaps(
    course_id: uuid.UUID,
    status: str | None = Query(None),
    limit: int = Query(50, ge=1, le=100),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    await get_course_or_404(db, course_id, user_id=user.id)
    gaps = await list_chat_gaps(db, user.id, course_id, status=status, limit=limit)
    return [LearningGapResponse(**serialize_learning_gap(g)) for g in gaps]


@router.get(
    "/courses/{course_id}/chat-gaps/stats",
    response_model=ChatGapStatsResponse,
    summary="Chat gap review statistics",
)
async def chat_gap_stats(
    course_id: uuid.UUID,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    await get_course_or_404(db, course_id, user_id=user.id)
    stats = await get_chat_gap_stats(db, user.id, course_id)
    return ChatGapStatsResponse(**stats)


@router.get(
    "/courses/{course_id}/chat-gaps/review-session",
    response_model=ChatGapReviewSessionResponse,
    summary="Due chat gaps for review",
)
async def chat_gap_review_session(
    course_id: uuid.UUID,
    max_items: int = Query(20, ge=1, le=50),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    await get_course_or_404(db, course_id, user_id=user.id)
    due = await get_due_chat_gaps(db, user.id, course_id, max_items=max_items)
    items = [
        ChatGapReviewSessionItem(
            id=str(g.id),
            gap_summary=g.gap_summary,
            user_question=g.user_question,
            answer_anchor=g.answer_anchor,
            review_mode=g.review_mode,
            gap_type=g.gap_type,
            next_review_at=g.next_review_at.isoformat() if g.next_review_at else None,
        )
        for g in due
    ]
    return ChatGapReviewSessionResponse(
        course_id=course_id,
        items=items,
        due_count=len(items),
    )


@router.get(
    "/chat-gaps/{gap_id}/dynamic-quiz",
    response_model=DynamicQuizPayload,
    summary="Generate a fresh quiz for a chat gap",
)
async def chat_gap_dynamic_quiz(
    gap_id: uuid.UUID,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    gap = await get_learning_gap_or_404(db, gap_id, user.id)
    payload = await generate_dynamic_quiz_for_gap(db, user.id, gap)
    return DynamicQuizPayload(**payload)


@router.post(
    "/chat-gaps/{gap_id}/review",
    response_model=ChatGapReviewResult,
    summary="Submit a chat gap review",
)
async def submit_chat_gap_review(
    gap_id: uuid.UUID,
    body: ChatGapReviewRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    gap = await get_learning_gap_or_404(db, gap_id, user.id)
    if gap.status == "dismissed":
        raise ValidationError("This gap was dismissed")

    feedback: str | None = None
    review_type = body.review_type or gap.review_mode

    if review_type == "flashcard":
        if body.rating is None:
            raise ValidationError("rating is required for flashcard review")
        gap = await submit_flashcard_review(db, gap, body.rating)
        feedback = "已记录复习结果"
    elif review_type == "dynamic_quiz":
        if not body.user_answer:
            raise ValidationError("user_answer is required for dynamic quiz")
        correct_answer = body.correct_answer or gap.answer_anchor
        ok, feedback = await grade_dynamic_quiz_answer(gap, body.user_answer, correct_answer)
        rating = 3 if ok else 1
        gap = await submit_flashcard_review(db, gap, rating)
    elif review_type == "feynman":
        if not body.explanation:
            raise ValidationError("explanation is required for feynman review")
        level, feedback = await grade_feynman_explanation(gap, body.explanation)
        rating = feynman_level_to_rating(level)
        gap = await submit_flashcard_review(db, gap, rating)
    else:
        raise ValidationError(f"Unknown review_type: {review_type}")

    await db.commit()
    await db.refresh(gap)
    return ChatGapReviewResult(
        gap_id=gap.id,
        success=True,
        feedback=feedback,
        next_review_at=gap.next_review_at.isoformat() if gap.next_review_at else None,
        status=gap.status,
        mastery_score=gap.mastery_score,
    )


@router.patch(
    "/chat-gaps/{gap_id}",
    response_model=LearningGapResponse,
    summary="Update chat gap status",
)
async def patch_chat_gap(
    gap_id: uuid.UUID,
    body: ChatGapPatchRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    gap = await get_learning_gap_or_404(db, gap_id, user.id)
    if body.status:
        gap.status = body.status
    await db.commit()
    await db.refresh(gap)
    return LearningGapResponse(**serialize_learning_gap(gap))
