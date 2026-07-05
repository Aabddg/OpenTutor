"""Centralized LLM output language policy.

Default: Simplified Chinese for all generated content.
Exceptions: foreign-language learning courses, or when source material requires English.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Literal
import uuid

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from config import settings

OutputMode = Literal["strict_zh", "strict_en", "bilingual"]

LANGUAGE_LEARNING_TEMPLATE = "Language Learner"
LANGUAGE_LEARNING_TAGS = frozenset({
    "language",
    "vocabulary",
    "grammar",
    "pronunciation",
    "conversation",
    "translation",
    "reading_comprehension",
})

TARGET_LANGUAGE_NAMES: dict[str, str] = {
    "en": "English",
    "ja": "Japanese",
    "ko": "Korean",
    "es": "Spanish",
    "fr": "French",
    "de": "German",
}


@dataclass(frozen=True)
class OutputLanguagePolicy:
    code: str
    mode: OutputMode
    target_language: str | None = None


def normalize_locale(value: str | None) -> str:
    if not value:
        return "zh"
    code = value.strip().lower().replace("_", "-").split("-")[0]
    return code or "zh"


def is_language_learning_context(
    preferences: dict | None,
    course_metadata: dict | None,
) -> bool:
    preferences = preferences or {}
    course_metadata = course_metadata or {}

    if preferences.get("language", "").strip().lower() == "auto":
        return True

    template_name = (course_metadata.get("template_name") or "").strip()
    if template_name == LANGUAGE_LEARNING_TEMPLATE:
        return True

    tags = course_metadata.get("tags") or []
    if isinstance(tags, list) and any(str(tag).lower() in LANGUAGE_LEARNING_TAGS for tag in tags):
        return True

    target_audience = (course_metadata.get("target_audience") or "").lower()
    if "language" in target_audience:
        return True

    return False


def resolve_output_language(
    *,
    preferences: dict | None = None,
    course_metadata: dict | None = None,
    ui_locale: str | None = None,
    explicit: str | None = None,
    app_default: str | None = None,
) -> OutputLanguagePolicy:
    """Resolve which language LLM outputs should use."""
    preferences = preferences or {}
    course_metadata = course_metadata or {}

    default = normalize_locale(app_default or settings.app_default_output_language)
    ui = normalize_locale(ui_locale) if ui_locale else default
    pref_lang = preferences.get("language", "").strip().lower()
    lang_learning = is_language_learning_context(preferences, course_metadata)

    if explicit:
        code = normalize_locale(explicit)
        if code == "zh":
            return OutputLanguagePolicy("zh", "strict_zh")
        if lang_learning:
            return OutputLanguagePolicy(code, "bilingual", target_language=code)
        return OutputLanguagePolicy(code, "strict_en" if code == "en" else "strict_zh")

    if pref_lang == "auto" or (lang_learning and pref_lang in ("", "auto")):
        target = normalize_locale(course_metadata.get("target_language") or "en")
        return OutputLanguagePolicy(ui, "bilingual", target_language=target)

    if lang_learning and pref_lang and pref_lang not in ("zh", "auto"):
        return OutputLanguagePolicy(pref_lang, "bilingual", target_language=pref_lang)

    if ui == "zh" or pref_lang == "zh" or default == "zh":
        return OutputLanguagePolicy("zh", "strict_zh")

    if pref_lang == "en":
        return OutputLanguagePolicy("en", "strict_en")

    if pref_lang in TARGET_LANGUAGE_NAMES and pref_lang != "zh":
        return OutputLanguagePolicy(pref_lang, "bilingual", target_language=pref_lang)

    return OutputLanguagePolicy(default, "strict_zh" if default == "zh" else "strict_en")


def build_llm_language_instruction(policy: OutputLanguagePolicy) -> str:
    if policy.mode == "strict_zh":
        return (
            "\n\n## Output Language\n"
            "Always respond in Simplified Chinese (简体中文). "
            "Keep code, formulas, variable names, and quoted source passages in their original language."
        )

    if policy.mode == "strict_en":
        return (
            "\n\n## Output Language\n"
            "Respond in English unless quoting source material in another language."
        )

    target = TARGET_LANGUAGE_NAMES.get(policy.target_language or "en", policy.target_language or "English")
    return (
        "\n\n## Output Language\n"
        f"Write explanations, headings, and instructions in Simplified Chinese (简体中文). "
        f"Example sentences, vocabulary drills, and practice content for the language being studied "
        f"should use {target}. Keep code and formulas unchanged."
    )


def augment_system_prompt(
    base: str,
    *,
    preferences: dict | None = None,
    course_metadata: dict | None = None,
    ui_locale: str | None = None,
    explicit: str | None = None,
    policy: OutputLanguagePolicy | None = None,
) -> str:
    """Append centralized language instructions to a system prompt."""
    if policy is None:
        from services.localization.request_locale import get_request_ui_locale

        policy = resolve_output_language(
            preferences=preferences,
            course_metadata=course_metadata,
            ui_locale=ui_locale or get_request_ui_locale(),
            explicit=explicit,
        )

    instruction = build_llm_language_instruction(policy)
    marker = "## Output Language"
    if marker in base:
        return base
    return base + instruction


async def load_course_language_context(
    db: AsyncSession,
    course_id: uuid.UUID,
) -> dict:
    """Load course metadata used for output language resolution."""
    from models.course import Course
    from models.progress import LearningTemplate

    result = await db.execute(select(Course).where(Course.id == course_id))
    course = result.scalar_one_or_none()
    if not course:
        return {}

    meta = dict(course.metadata_ or {})
    if course.template_id:
        template = await db.get(LearningTemplate, course.template_id)
        if template:
            meta.setdefault("template_name", template.name)
            if template.tags:
                meta.setdefault("tags", list(template.tags))
            if template.target_audience:
                meta.setdefault("target_audience", template.target_audience)

    return meta


async def resolve_course_output_language(
    db: AsyncSession,
    user_id: uuid.UUID,
    course_id: uuid.UUID,
    *,
    explicit: str | None = None,
) -> OutputLanguagePolicy:
    from services.localization.request_locale import get_request_ui_locale
    from services.preference.engine import resolve_preferences

    resolved = await resolve_preferences(db, user_id, course_id)
    course_metadata = await load_course_language_context(db, course_id)
    return resolve_output_language(
        preferences=resolved.preferences,
        course_metadata=course_metadata,
        ui_locale=get_request_ui_locale(),
        explicit=explicit,
    )
