"""Unified learning profile resolver."""

from __future__ import annotations

import uuid
from dataclasses import dataclass

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from models.course import Course
from models.progress import LearningTemplate
from schemas.preference import ResolvedPreferences
from services.learning_profile.contract import normalize_preferences
from services.learning_profile.generation_profile import GenerationProfile, build_generation_profile
from services.learning_profile.layout_bridge import resolve_block_template_id
from services.localization.output_language import load_course_language_context
from services.localization.request_locale import get_request_ui_locale
from services.preference.engine import resolve_preferences


@dataclass(frozen=True)
class LearningProfile:
    preferences: dict[str, str]
    sources: dict[str, str]
    course_metadata: dict
    template_id: uuid.UUID | None
    template_name: str | None
    block_template_id: str
    generation: GenerationProfile

    def as_llm_kwargs(self) -> dict:
        return {
            "preferences": self.preferences,
            "course_metadata": self.course_metadata,
            "output_policy": self.generation.language_policy,
            "generation": self.generation,
        }


async def resolve_learning_profile(
    db: AsyncSession,
    user_id: uuid.UUID,
    course_id: uuid.UUID,
    *,
    scene: str | None = None,
    explicit_language: str | None = None,
) -> LearningProfile:
    """Single entry point for all learning-preference consumers."""
    resolved: ResolvedPreferences = await resolve_preferences(
        db, user_id, course_id, scene=scene,
    )
    course_metadata = await load_course_language_context(db, course_id)

    template_id: uuid.UUID | None = None
    template_name: str | None = None

    course_result = await db.execute(select(Course).where(Course.id == course_id))
    course = course_result.scalar_one_or_none()
    if course and course.template_id:
        template_id = course.template_id
        template = await db.get(LearningTemplate, template_id)
        if template:
            template_name = template.name

    prefs = normalize_preferences(resolved.preferences)
    generation = build_generation_profile(
        prefs,
        course_metadata=course_metadata,
        ui_locale=get_request_ui_locale(),
        explicit_language=explicit_language,
    )
    block_template_id = resolve_block_template_id(
        prefs.get("layout_preset"),
        template_name=template_name,
    )

    return LearningProfile(
        preferences=prefs,
        sources=resolved.sources,
        course_metadata=course_metadata,
        template_id=template_id,
        template_name=template_name,
        block_template_id=block_template_id,
        generation=generation,
    )
