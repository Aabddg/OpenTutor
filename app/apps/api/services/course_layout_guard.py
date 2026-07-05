"""Helpers for course workspace layout guardrails."""

from __future__ import annotations

import uuid

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from models.course import Course


async def is_layout_locked(db: AsyncSession, course_id: uuid.UUID) -> bool:
    """Return True when auto-configured fixed layout should not be mutated by agents."""
    result = await db.execute(select(Course).where(Course.id == course_id))
    course = result.scalar_one_or_none()
    if not course:
        return False
    metadata = course.metadata_ or {}
    return bool(metadata.get("layout_locked")) or metadata.get("layout_mode") == "fixed"
