"""Canonical preference contract for learning profile dimensions."""

from __future__ import annotations

from typing import Final

GENERATION_DIMENSIONS: Final[frozenset[str]] = frozenset({
    "note_format",
    "detail_level",
    "language",
    "layout_preset",
    "explanation_style",
    "quiz_difficulty",
    "visual_preference",
})

NOTE_FORMATS: Final[frozenset[str]] = frozenset({
    "guided", "bullet_point", "table", "mind_map", "step_by_step", "summary",
})
DETAIL_LEVELS: Final[frozenset[str]] = frozenset({"concise", "balanced", "detailed"})
LANGUAGES: Final[frozenset[str]] = frozenset({"zh", "en", "auto"})
LAYOUT_PRESETS: Final[frozenset[str]] = frozenset({
    "balanced", "notesFocused", "quizFocused", "chatFocused", "fullNotes",
})
EXPLANATION_STYLES: Final[frozenset[str]] = frozenset({
    "formal", "conversational", "socratic", "example_heavy", "step_by_step",
})
QUIZ_DIFFICULTIES: Final[frozenset[str]] = frozenset({
    "easy", "medium", "hard", "adaptive",
})
VISUAL_PREFERENCES: Final[frozenset[str]] = frozenset({
    "auto", "text_heavy", "diagram_heavy", "mixed",
})

_DIMENSION_VALUES: dict[str, frozenset[str]] = {
    "note_format": NOTE_FORMATS,
    "detail_level": DETAIL_LEVELS,
    "language": LANGUAGES,
    "layout_preset": LAYOUT_PRESETS,
    "explanation_style": EXPLANATION_STYLES,
    "quiz_difficulty": QUIZ_DIFFICULTIES,
    "visual_preference": VISUAL_PREFERENCES,
}

# Legacy template values → canonical
_NORMALIZE_ALIASES: dict[tuple[str, str], str] = {
    ("visual_preference", "maximum"): "diagram_heavy",
    ("visual_preference", "minimal"): "text_heavy",
    ("quiz_difficulty", "medium"): "medium",
    ("explanation_style", "step_by_step"): "step_by_step",
}


def normalize_preference_value(dimension: str, value: str) -> str:
    """Normalize a raw preference value to a canonical enum member."""
    cleaned = (value or "").strip()
    if not cleaned:
        return cleaned
    alias = _NORMALIZE_ALIASES.get((dimension, cleaned.lower()))
    if alias:
        return alias
    allowed = _DIMENSION_VALUES.get(dimension)
    if allowed and cleaned in allowed:
        return cleaned
    lowered = cleaned.lower()
    if allowed and lowered in allowed:
        return lowered
    return cleaned


def validate_preference_value(dimension: str, value: str) -> str | None:
    """Return an error message if invalid, else None."""
    if dimension not in GENERATION_DIMENSIONS:
        return None
    normalized = normalize_preference_value(dimension, value)
    allowed = _DIMENSION_VALUES.get(dimension)
    if allowed and normalized not in allowed:
        return f"{dimension}: '{value}' is not a supported value"
    return None


def normalize_preferences(preferences: dict[str, str]) -> dict[str, str]:
    """Normalize all known generation dimensions in a preference dict."""
    out = dict(preferences)
    for dim in GENERATION_DIMENSIONS:
        if dim in out:
            out[dim] = normalize_preference_value(dim, out[dim])
    return out
