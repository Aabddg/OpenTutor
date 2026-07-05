"""Unit tests for weekly learning activity aggregation."""

from datetime import datetime, timedelta, timezone

import pytest

from services.progress.weekly_activity import (
    apply_quiz_minutes_to_daily,
    compute_chat_study_minutes,
    compute_quiz_study_minutes,
    merge_active_days,
    utc_date_key,
)


class _QuizRow:
    def __init__(self, answered_at: datetime, answer_time_ms: int | None = None, is_correct: bool = True):
        self.answered_at = answered_at
        self.answer_time_ms = answer_time_ms
        self.is_correct = is_correct


def test_compute_quiz_study_minutes_uses_measured_time():
    now = datetime.now(timezone.utc)
    rows = [
        _QuizRow(now, answer_time_ms=90_000),
        _QuizRow(now, answer_time_ms=150_000),
    ]
    # 240s total → 4 minutes
    assert compute_quiz_study_minutes(rows) == 4


def test_compute_quiz_study_minutes_fallback_without_timing():
    now = datetime.now(timezone.utc)
    rows = [_QuizRow(now), _QuizRow(now), _QuizRow(now)]
    assert compute_quiz_study_minutes(rows) == 6


def test_compute_chat_study_minutes_single_burst():
    base = datetime(2026, 7, 1, 12, 0, tzinfo=timezone.utc)
    timestamps = [base, base + timedelta(minutes=5), base + timedelta(minutes=8)]
    assert compute_chat_study_minutes(timestamps) == 9


def test_compute_chat_study_minutes_two_bursts():
    base = datetime(2026, 7, 1, 12, 0, tzinfo=timezone.utc)
    timestamps = [
        base,
        base + timedelta(minutes=2),
        base + timedelta(hours=1),
        base + timedelta(hours=1, minutes=4),
    ]
    # burst1: 2 min → 3 min; burst2: 4 min → 5 min
    assert compute_chat_study_minutes(timestamps) == 8


def test_merge_active_days():
    assert merge_active_days({"2026-07-01"}, {"2026-07-01", "2026-07-02"}) == 2


def test_apply_quiz_minutes_to_daily():
    day = utc_date_key(datetime.now(timezone.utc))
    daily = {day: {"date": day, "study_minutes": 0, "quiz_total": 0, "quiz_correct": 0}}
    apply_quiz_minutes_to_daily(
        daily,
        [_QuizRow(datetime.now(timezone.utc), answer_time_ms=120_000)],
    )
    assert daily[day]["study_minutes"] == 2
