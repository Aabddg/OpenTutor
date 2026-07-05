"""Seed course-scoped preferences from a learning template."""

from __future__ import annotations

import uuid

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from models.preference import UserPreference
from models.progress import LearningTemplate
from services.learning_profile.contract import normalize_preference_value, GENERATION_DIMENSIONS
from services.preference.engine import save_preference


async def archive_course_template_preferences(
    db: AsyncSession,
    user_id: uuid.UUID,
    course_id: uuid.UUID,
) -> int:
    """Archive course prefs seeded from templates before re-applying."""
    result = await db.execute(
        select(UserPreference).where(
            UserPreference.user_id == user_id,
            UserPreference.course_id == course_id,
            UserPreference.scope == "course",
            UserPreference.source == "template",
        )
    )
    prefs = result.scalars().all()
    from datetime import datetime, timezone

    now = datetime.now(timezone.utc)
    for pref in prefs:
        pref.dismissed_at = now
    return len(prefs)


async def seed_course_template_preferences(
    db: AsyncSession,
    user_id: uuid.UUID,
    course_id: uuid.UUID,
    template_id: uuid.UUID,
    *,
    replace_existing: bool = True,
) -> dict:
    """Write LearningTemplate preferences as course-scoped prefs."""
    template = await db.get(LearningTemplate, template_id)
    if not template:
        return {"error": "Template not found"}

    if replace_existing:
        await archive_course_template_preferences(db, user_id, course_id)

    raw_prefs = template.preferences or {}
    applied = 0
    for dimension, value in raw_prefs.items():
        if dimension not in GENERATION_DIMENSIONS:
            continue
        normalized = normalize_preference_value(dimension, str(value))
        await save_preference(
            db,
            user_id=user_id,
            dimension=dimension,
            value=normalized,
            scope="course",
            course_id=course_id,
            source="template",
            confidence=0.3,
        )
        applied += 1

    return {
        "template": template.name,
        "applied_preferences": applied,
        "scope": "course",
    }
