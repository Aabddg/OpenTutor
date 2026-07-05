"""Flashcard output normalization and validation."""

from __future__ import annotations

import re
from typing import Any

VALID_DIFFICULTIES = frozenset({"easy", "medium", "hard"})

_DIFFICULTY_ALIASES = {
    "简单": "easy",
    "容易": "easy",
    "中等": "medium",
    "困难": "hard",
    "难": "hard",
}


def _clean(value: Any) -> str:
    return re.sub(r"\s+", " ", str(value or "")).strip()


def normalize_flashcard(card: dict[str, Any]) -> dict[str, Any] | None:
    """Normalize one flashcard; return None if unusable."""
    front = _clean(card.get("front") or card.get("question") or card.get("q"))
    back = _clean(card.get("back") or card.get("answer") or card.get("a"))
    if len(front) < 4 or len(back) < 2:
        return None

    raw_diff = _clean(card.get("difficulty")).lower()
    difficulty = _DIFFICULTY_ALIASES.get(raw_diff, raw_diff)
    if difficulty not in VALID_DIFFICULTIES:
        difficulty = "medium"

    return {"front": front, "back": back, "difficulty": difficulty}


def normalize_flashcard_batch(cards: list[Any]) -> tuple[list[dict[str, str]], int]:
    """Validate and dedupe flashcards. Returns (valid_cards, discarded_count)."""
    if not isinstance(cards, list):
        return [], 0

    seen: set[str] = set()
    valid: list[dict[str, str]] = []
    discarded = 0

    for item in cards:
        if not isinstance(item, dict):
            discarded += 1
            continue
        normalized = normalize_flashcard(item)
        if normalized is None:
            discarded += 1
            continue
        key = re.sub(r"\s+", "", normalized["front"].lower())
        if key in seen:
            discarded += 1
            continue
        seen.add(key)
        valid.append(normalized)

    return valid, discarded
