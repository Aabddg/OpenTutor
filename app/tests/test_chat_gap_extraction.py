"""Tests for chat-derived learning gap extraction and FSRS."""

from __future__ import annotations

import json

from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

import pytest

from services.progress.chat_gaps import (
    _is_gap_due,
    _normalize_gap_type,
    _normalize_review_mode,
    _word_overlap,
    feynman_level_to_rating,
    parse_gap_extraction_response,
)
from services.spaced_repetition.fsrs import FSRSCard, review_card


@pytest.mark.asyncio
async def test_parse_gap_extraction_response():
    raw = json.dumps({
        "gaps": [{
            "should_review": True,
            "gap_summary": "不理解 ASCII 编码",
            "answer_anchor": "ASCII 是字符与数字的映射",
            "review_mode": "flashcard",
            "gap_type": "terminology",
            "confidence": 0.9,
        }]
    })
    items = await parse_gap_extraction_response(raw)
    assert len(items) == 1
    assert items[0]["gap_summary"].startswith("不理解")


@pytest.mark.asyncio
async def test_parse_gap_extraction_empty_array():
    items = await parse_gap_extraction_response('{"gaps": []}')
    assert items == []


def test_normalize_review_mode_and_gap_type():
    assert _normalize_review_mode("DYNAMIC_QUIZ") == "dynamic_quiz"
    assert _normalize_review_mode("invalid") == "flashcard"
    assert _normalize_gap_type("application") == "application"
    assert _normalize_gap_type("other") == "conceptual"


def test_word_overlap():
    assert _word_overlap("ascii 编码", "ascii 是什么") > 0.2
    assert _word_overlap("hello", "world") == 0.0


def test_feynman_level_to_rating():
    assert feynman_level_to_rating("understood") == 4
    assert feynman_level_to_rating("failed") == 1


def test_fsrs_review_on_new_gap_card():
    card = FSRSCard()
    updated, _ = review_card(card, 3)
    assert updated.reps == 1
    assert updated.stability > 0
    assert updated.due is not None


def test_is_gap_due_active_when_review_time_passed():
    now = datetime.now(timezone.utc)
    gap = SimpleNamespace(status="active", next_review_at=now - timedelta(hours=1))
    assert _is_gap_due(gap, now) is True


def test_is_gap_due_pending_before_review_time():
    now = datetime.now(timezone.utc)
    gap = SimpleNamespace(status="pending", next_review_at=now + timedelta(hours=2))
    assert _is_gap_due(gap, now) is False


def test_is_gap_due_pending_after_review_time():
    now = datetime.now(timezone.utc)
    gap = SimpleNamespace(status="pending", next_review_at=now - timedelta(minutes=5))
    assert _is_gap_due(gap, now) is True


def test_is_gap_due_mastered_excluded():
    now = datetime.now(timezone.utc)
    gap = SimpleNamespace(status="mastered", next_review_at=now - timedelta(hours=1))
    assert _is_gap_due(gap, now) is False
