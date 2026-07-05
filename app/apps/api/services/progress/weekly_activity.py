"""Weekly learning time and active-day aggregation.

Inspired by common open-source learning apps:
- Anki: active day = any review; time from measured answer durations
- Duolingo: active day = any lesson/quiz completed
- Fallback estimate when duration telemetry is missing (~2 min/item)
"""

from __future__ import annotations

import uuid
from collections import defaultdict
from datetime import datetime, timedelta, timezone

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from models.chat_message import ChatMessageLog
from models.chat_session import ChatSession
from models.ingestion import StudySession
from models.practice import PracticeResult

# Fallback when answer_time_ms is missing (seconds → ~2 min per question)
MINUTES_PER_QUIZ_FALLBACK = 2
MIN_CHAT_BURST_MINUTES = 3
MAX_CHAT_BURST_MINUTES = 45
CHAT_BURST_GAP = timedelta(minutes=20)


def utc_date_key(dt: datetime) -> str:
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc).strftime("%Y-%m-%d")


def compute_quiz_study_minutes(results: list[PracticeResult]) -> int:
    """Sum quiz study time; prefer measured answer_time_ms, else fallback per item."""
    if not results:
        return 0
    total_ms = sum(r.answer_time_ms or 0 for r in results)
    if total_ms >= 30_000:
        return max(1, round(total_ms / 60_000))
    return len(results) * MINUTES_PER_QUIZ_FALLBACK


def compute_chat_study_minutes(timestamps: list[datetime]) -> int:
    """Estimate chat tutoring time from user message bursts (same day, ≤20 min apart)."""
    if not timestamps:
        return 0

    ordered = sorted(
        (ts.replace(tzinfo=timezone.utc) if ts.tzinfo is None else ts.astimezone(timezone.utc))
        for ts in timestamps
    )
    total_minutes = 0
    burst_start = ordered[0]
    burst_end = ordered[0]

    for ts in ordered[1:]:
        if ts - burst_end <= CHAT_BURST_GAP:
            burst_end = ts
            continue
        total_minutes += _burst_minutes(burst_start, burst_end)
        burst_start = ts
        burst_end = ts

    total_minutes += _burst_minutes(burst_start, burst_end)
    return total_minutes


def _burst_minutes(start: datetime, end: datetime) -> int:
    span = max(0, (end - start).total_seconds())
    if span < 60:
        return MIN_CHAT_BURST_MINUTES
    return min(MAX_CHAT_BURST_MINUTES, max(MIN_CHAT_BURST_MINUTES, round(span / 60) + 1))


def merge_active_days(*date_sets: set[str]) -> int:
    merged: set[str] = set()
    for group in date_sets:
        merged |= group
    return len(merged)


async def compute_week_learning_stats(
    db: AsyncSession,
    user_id: uuid.UUID,
    start: datetime,
    end: datetime,
) -> dict:
    """Aggregate study minutes, active days, and quiz accuracy for [start, end)."""
    sess_result = await db.execute(
        select(StudySession).where(
            StudySession.user_id == user_id,
            StudySession.started_at >= start,
            StudySession.started_at < end,
        )
    )
    sessions = sess_result.scalars().all()
    session_minutes = sum(s.duration_minutes or 0 for s in sessions)
    session_days = {
        utc_date_key(s.started_at)
        for s in sessions
        if s.started_at
    }

    quiz_result = await db.execute(
        select(PracticeResult).where(
            PracticeResult.user_id == user_id,
            PracticeResult.answered_at >= start,
            PracticeResult.answered_at < end,
        )
    )
    quizzes = quiz_result.scalars().all()
    quiz_minutes = compute_quiz_study_minutes(quizzes)
    quiz_days = {
        utc_date_key(q.answered_at)
        for q in quizzes
        if q.answered_at
    }
    quiz_total = len(quizzes)
    quiz_correct = sum(1 for q in quizzes if q.is_correct)
    accuracy = round(quiz_correct / quiz_total * 100, 1) if quiz_total > 0 else 0.0

    chat_result = await db.execute(
        select(ChatMessageLog.created_at)
        .join(ChatSession, ChatSession.id == ChatMessageLog.session_id)
        .where(
            ChatSession.user_id == user_id,
            ChatMessageLog.role == "user",
            ChatMessageLog.created_at >= start,
            ChatMessageLog.created_at < end,
        )
        .order_by(ChatMessageLog.created_at)
    )
    chat_timestamps = [row[0] for row in chat_result.all() if row[0] is not None]
    chat_minutes = compute_chat_study_minutes(chat_timestamps)
    chat_days = {utc_date_key(ts) for ts in chat_timestamps}

    # Session rows are sparse today; quiz/chat cover most real activity.
    study_minutes = session_minutes + quiz_minutes + chat_minutes
    active_days = merge_active_days(session_days, quiz_days, chat_days)

    return {
        "study_minutes": study_minutes,
        "active_days": active_days,
        "quiz_total": quiz_total,
        "quiz_correct": quiz_correct,
        "accuracy": accuracy,
    }


def apply_quiz_minutes_to_daily(
    daily: dict[str, dict],
    quizzes: list[PracticeResult],
) -> None:
    """Add estimated study minutes per day from quiz results (for trend charts)."""
    by_day: dict[str, list[PracticeResult]] = defaultdict(list)
    for quiz in quizzes:
        if quiz.answered_at:
            by_day[utc_date_key(quiz.answered_at)].append(quiz)

    for day, day_quizzes in by_day.items():
        if day in daily:
            daily[day]["study_minutes"] += compute_quiz_study_minutes(day_quizzes)
