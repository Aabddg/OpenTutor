"""Inject the student's current chapter/page into agent context (RAG + prompts)."""

from __future__ import annotations

import logging
import uuid

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from models.content import CourseContentTree
from services.agent.state import AgentContext
from services.ingestion.content_normalize import prepare_content_for_display

logger = logging.getLogger(__name__)

_MAX_EXCERPT = 3_000


async def enrich_context_with_chapter_page(
    db: AsyncSession,
    ctx: AgentContext,
) -> None:
    """Prepend the open chapter to RAG docs and metadata when tab_context carries a node id."""
    tab = ctx.tab_context if isinstance(ctx.tab_context, dict) else {}
    raw_node_id = tab.get("content_node_id")
    if not raw_node_id:
        return

    try:
        node_uuid = uuid.UUID(str(raw_node_id))
    except (TypeError, ValueError):
        logger.debug("Invalid content_node_id in tab_context: %r", raw_node_id)
        return

    result = await db.execute(
        select(CourseContentTree).where(
            CourseContentTree.id == node_uuid,
            CourseContentTree.course_id == ctx.course_id,
        )
    )
    node = result.scalar_one_or_none()
    if not node:
        return

    excerpt = (tab.get("content_excerpt") or "").strip()
    if not excerpt and node.content:
        excerpt = prepare_content_for_display(
            node.content,
            source_file=node.source_file or "",
        )
    if len(excerpt) > _MAX_EXCERPT:
        excerpt = excerpt[: _MAX_EXCERPT - 1].rstrip() + "…"

    chapter_title = str(tab.get("chapter_title") or node.title or "Current chapter")
    module_path = str(tab.get("module_path") or "").strip()

    chapter_doc = {
        "title": chapter_title,
        "content": excerpt,
        "source_file": f"chapter:{node.id}",
        "node_id": str(node.id),
        "is_current_chapter": True,
    }

    others = [
        doc
        for doc in ctx.content_docs
        if str(doc.get("node_id") or "") != str(node.id)
        and str(doc.get("source_file") or "") != f"chapter:{node.id}"
    ]
    ctx.content_docs = [chapter_doc, *others]

    ctx.metadata["page_context"] = {
        "page": tab.get("page") or "unit",
        "content_node_id": str(node.id),
        "chapter_title": chapter_title,
        "module_path": module_path,
        "has_excerpt": bool(excerpt),
    }

    if tab.get("page") == "unit" or ctx.active_tab == "unit":
        ctx.active_tab = "unit"
