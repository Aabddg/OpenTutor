"""Map resolved preferences to concrete generation parameters."""

from __future__ import annotations

from dataclasses import dataclass

from services.learning_profile.contract import normalize_preferences
from services.localization.output_language import (
    OutputLanguagePolicy,
    resolve_output_language,
)


@dataclass(frozen=True)
class GenerationProfile:
    note_format: str
    detail_level: str
    explanation_style: str
    visual_preference: str
    quiz_difficulty: str
    layout_preset: str
    language: str
    quiz_mode_hint: str | None
    quiz_request_difficulty: str | None  # easy|medium|hard or None for adaptive
    language_policy: OutputLanguagePolicy

    def as_dict(self) -> dict[str, str | None]:
        return {
            "note_format": self.note_format,
            "detail_level": self.detail_level,
            "explanation_style": self.explanation_style,
            "visual_preference": self.visual_preference,
            "quiz_difficulty": self.quiz_difficulty,
            "layout_preset": self.layout_preset,
            "language": self.language,
            "quiz_mode_hint": self.quiz_mode_hint,
            "quiz_request_difficulty": self.quiz_request_difficulty,
        }


def _map_quiz_difficulty(quiz_difficulty: str) -> str | None:
    if quiz_difficulty in ("easy", "medium", "hard"):
        return quiz_difficulty
    return None


def build_generation_profile(
    preferences: dict[str, str],
    *,
    course_metadata: dict | None = None,
    ui_locale: str | None = None,
    explicit_language: str | None = None,
) -> GenerationProfile:
    prefs = normalize_preferences(preferences)
    course_metadata = course_metadata or {}
    quiz_diff = prefs.get("quiz_difficulty", "adaptive")
    learning_mode = (course_metadata.get("learning_mode") or "").strip()
    quiz_mode_hint = learning_mode if learning_mode in {
        "course_following", "self_paced", "exam_prep", "maintenance",
    } else None

    language_policy = resolve_output_language(
        preferences=prefs,
        course_metadata=course_metadata,
        ui_locale=ui_locale,
        explicit=explicit_language,
    )

    return GenerationProfile(
        note_format=prefs.get("note_format", "guided"),
        detail_level=prefs.get("detail_level", "balanced"),
        explanation_style=prefs.get("explanation_style", "step_by_step"),
        visual_preference=prefs.get("visual_preference", "auto"),
        quiz_difficulty=quiz_diff,
        layout_preset=prefs.get("layout_preset", "balanced"),
        language=prefs.get("language", "zh"),
        quiz_mode_hint=quiz_mode_hint,
        quiz_request_difficulty=_map_quiz_difficulty(quiz_diff),
        language_policy=language_policy,
    )


def build_preference_prompt_block(profile: GenerationProfile) -> str:
    """Human-readable learning profile block for LLM system prompts."""
    lines = [
        "## Learning Profile",
        f"- note_format: {profile.note_format}",
        f"- detail_level: {profile.detail_level}",
        f"- explanation_style: {profile.explanation_style}",
        f"- visual_preference: {profile.visual_preference}",
        f"- quiz_difficulty: {profile.quiz_difficulty}",
        f"- layout_preset: {profile.layout_preset}",
        f"- language: {profile.language}",
    ]
    if profile.quiz_mode_hint:
        lines.append(f"- learning_mode: {profile.quiz_mode_hint}")
    return "\n".join(lines)
