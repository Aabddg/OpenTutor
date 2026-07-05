"""Resolve language preferences and course metadata for every generation entry point."""

from __future__ import annotations

from dataclasses import dataclass
import uuid

from sqlalchemy.ext.asyncio import AsyncSession

from services.learning_profile.generation_profile import GenerationProfile
from services.learning_profile.resolver import LearningProfile, resolve_learning_profile
from services.localization.output_language import (
    OutputLanguagePolicy,
    load_course_language_context,
    resolve_course_output_language,
    resolve_output_language,
)


@dataclass(frozen=True)
class GenerationContext:
    preferences: dict
    course_metadata: dict
    output_policy: OutputLanguagePolicy
    generation: GenerationProfile | None = None

    def as_llm_kwargs(self) -> dict:
        kwargs = {
            "preferences": self.preferences,
            "course_metadata": self.course_metadata,
            "output_policy": self.output_policy,
        }
        if self.generation is not None:
            kwargs["generation"] = self.generation
        return kwargs


async def build_generation_context(
    db: AsyncSession,
    course_id: uuid.UUID,
    *,
    user_id: uuid.UUID | None = None,
    explicit: str | None = None,
) -> GenerationContext:
    """Load prefs + course metadata + output language policy for content generation."""
    if user_id is not None:
        profile: LearningProfile = await resolve_learning_profile(
            db, user_id, course_id, explicit_language=explicit,
        )
        return GenerationContext(
            preferences=profile.preferences,
            course_metadata=profile.course_metadata,
            output_policy=profile.generation.language_policy,
            generation=profile.generation,
        )

    course_metadata = await load_course_language_context(db, course_id)
    output_policy = resolve_output_language(
        course_metadata=course_metadata,
        explicit=explicit or "zh",
    )
    return GenerationContext(
        preferences={},
        course_metadata=course_metadata,
        output_policy=output_policy,
        generation=None,
    )
