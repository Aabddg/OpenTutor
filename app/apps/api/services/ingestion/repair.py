"""Repair ingestion outcomes when content nodes were lost mid-transaction."""

from __future__ import annotations

import asyncio
import logging
import uuid

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from models.content import CourseContentTree
from models.ingestion import IngestionJob
from services.ingestion.dispatch import dispatch_content

logger = logging.getLogger(__name__)


async def repair_missing_content_tree(db: AsyncSession, course_id: uuid.UUID) -> int:
    """Re-dispatch completed jobs when the DB has no content tree nodes.

    This can happen if the API reloaded while a transaction was in-flight.
    Returns the number of nodes written.
    """
    count_result = await db.execute(
        select(func.count())
        .select_from(CourseContentTree)
        .where(CourseContentTree.course_id == course_id)
    )
    if (count_result.scalar() or 0) > 0:
        return 0

    result = await db.execute(
        select(IngestionJob)
        .where(
            IngestionJob.course_id == course_id,
            IngestionJob.status == "completed",
            IngestionJob.dispatched.is_(True),
            IngestionJob.extracted_markdown.isnot(None),
        )
        .order_by(IngestionJob.created_at.desc())
    )
    jobs = result.scalars().all()

    nodes_written = 0
    for job in jobs:
        dispatched = job.dispatched_to if isinstance(job.dispatched_to, dict) else {}
        if not dispatched.get("content_tree"):
            continue
        repair_result = await dispatch_content(db, job)
        nodes_written += int(repair_result.get("content_tree") or 0)

    if nodes_written:
        await db.commit()
        logger.info(
            "Repaired missing content tree for course %s (%d nodes)",
            course_id,
            nodes_written,
        )
        asyncio.create_task(_summarize_titles_after_repair(course_id))
    return nodes_written


async def _summarize_titles_after_repair(course_id: uuid.UUID) -> None:
    """Run title cleanup in the background so read endpoints stay fast."""
    try:
        from database import async_session
        from services.ingestion.auto_generation.titles import auto_summarize_titles

        await auto_summarize_titles(async_session, course_id)
    except Exception:
        logger.exception("Title summarization after repair failed (non-critical)")


async def resegment_course_content_tree(db: AsyncSession, course_id: uuid.UUID) -> dict:
    """Rebuild the content tree with finer section/chapter splits.

    Re-dispatches completed ingestion jobs so README-style imports gain
    heading-based chapters instead of one coarse unit.
    """
    result = await db.execute(
        select(IngestionJob)
        .where(
            IngestionJob.course_id == course_id,
            IngestionJob.status == "completed",
            IngestionJob.extracted_markdown.isnot(None),
        )
        .order_by(IngestionJob.created_at.desc())
    )
    jobs = result.scalars().all()
    sources_done = 0
    nodes_written = 0

    for job in jobs:
        dispatched = job.dispatched_to if isinstance(job.dispatched_to, dict) else {}
        if not dispatched.get("content_tree"):
            continue
        repair_result = await dispatch_content(db, job)
        written = int(repair_result.get("content_tree") or 0)
        if written:
            sources_done += 1
            nodes_written += written

    if nodes_written:
        await db.commit()
        from services.ingestion.outline_organizer import organize_course_outline

        organize_stats: dict = {"outline": False, "modules": 0}
        try:
            organize_stats = await organize_course_outline(db, course_id)
        except Exception:
            logger.exception("Outline organization failed for course %s (non-critical)", course_id)
        asyncio.create_task(_summarize_titles_after_repair(course_id))
        logger.info(
            "Resegmented content tree for course %s (%d sources, %d nodes)",
            course_id,
            sources_done,
            nodes_written,
        )
        return {"sources": sources_done, "nodes": nodes_written, **organize_stats}

    return {"sources": sources_done, "nodes": nodes_written}


async def organize_course_chapters(db: AsyncSession, course_id: uuid.UUID) -> dict:
    """Add 课程大纲 + module groups and localize section titles."""
    from services.ingestion.outline_organizer import organize_course_outline

    stats = await organize_course_outline(db, course_id)
    if stats.get("outline"):
        asyncio.create_task(_summarize_titles_after_repair(course_id))
    return stats


async def normalize_stored_content_nodes(db: AsyncSession, course_id: uuid.UUID) -> int:
    """Persist cleaned markdown for nodes that still contain scrape boilerplate."""
    from services.ingestion.content_normalize import (
        needs_content_localization,
        prepare_content_for_display,
    )

    result = await db.execute(
        select(CourseContentTree).where(
            CourseContentTree.course_id == course_id,
            CourseContentTree.content.isnot(None),
        )
    )
    nodes = result.scalars().all()
    updated = 0
    for node in nodes:
        raw = node.content or ""
        if not raw or not needs_content_localization(raw):
            continue
        cleaned = prepare_content_for_display(raw, source_file=node.source_file or "")
        if cleaned and cleaned != raw:
            node.content = cleaned
            updated += 1
    if updated:
        await db.commit()
        logger.info("Normalized stored content for %d nodes in course %s", updated, course_id)
    return updated
