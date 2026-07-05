"""Retrieve chapter-scoped evidence for quiz generation."""

from __future__ import annotations

import logging
import uuid

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from models.content import CourseContentTree, INFO_CATEGORIES
from models.generated_asset import GeneratedAsset
from services.ingestion.content_normalize import prepare_content_for_display
from services.quiz_pipeline.types import EvidenceBundle, EvidenceChunk, QuizGenerationRequest

logger = logging.getLogger(__name__)

CHUNK_SIZE_CHARS = 2048
CHUNK_OVERLAP_CHARS = 200
SHORT_CONTENT_THRESHOLD = 500


def chunk_text(
    text: str,
    *,
    node_id: str | None = None,
    source: str = "content",
    chunk_size: int = CHUNK_SIZE_CHARS,
    overlap: int = CHUNK_OVERLAP_CHARS,
) -> list[EvidenceChunk]:
    cleaned = text.strip()
    if not cleaned:
        return []

    if len(cleaned) <= chunk_size:
        return [EvidenceChunk(text=cleaned, node_id=node_id, chunk_index=0, source=source)]

    chunks: list[EvidenceChunk] = []
    start = 0
    index = 0
    while start < len(cleaned):
        end = min(start + chunk_size, len(cleaned))
        piece = cleaned[start:end].strip()
        if piece:
            chunks.append(
                EvidenceChunk(text=piece, node_id=node_id, chunk_index=index, source=source)
            )
            index += 1
        if end >= len(cleaned):
            break
        start = max(end - overlap, start + 1)

    return chunks


async def _fetch_node_notes(
    db: AsyncSession,
    user_id: uuid.UUID,
    course_id: uuid.UUID,
    node_id: uuid.UUID,
) -> str:
    result = await db.execute(
        select(GeneratedAsset)
        .where(
            GeneratedAsset.user_id == user_id,
            GeneratedAsset.course_id == course_id,
            GeneratedAsset.asset_type == "notes",
            GeneratedAsset.is_archived == False,  # noqa: E712
        )
        .order_by(GeneratedAsset.version.desc(), GeneratedAsset.created_at.desc())
    )
    for asset in result.scalars().all():
        meta = asset.metadata_ or {}
        if meta.get("source_node_id") == str(node_id):
            markdown = ""
            if isinstance(asset.content, dict):
                markdown = str(asset.content.get("markdown") or "")
            return markdown.strip()
    return ""


async def _hybrid_fallback(
    db: AsyncSession,
    course_id: uuid.UUID,
    query: str,
    *,
    limit: int = 3,
) -> list[EvidenceChunk]:
    try:
        from services.search.hybrid import hybrid_search

        results = await hybrid_search(db, course_id, query, limit=limit)
        chunks: list[EvidenceChunk] = []
        for index, doc in enumerate(results):
            content = str(doc.get("content") or "")[:2000].strip()
            if not content:
                continue
            chunks.append(
                EvidenceChunk(
                    text=content,
                    node_id=str(doc.get("node_id") or "") or None,
                    chunk_index=index,
                    source="search",
                )
            )
        return chunks
    except (ImportError, ConnectionError, TimeoutError, ValueError, RuntimeError) as exc:
        logger.debug("Hybrid search fallback skipped: %s", exc)
        return []


async def retrieve_evidence(
    db: AsyncSession,
    user_id: uuid.UUID,
    request: QuizGenerationRequest,
    *,
    preloaded_content: str | None = None,
    preloaded_title: str | None = None,
) -> EvidenceBundle:
    """Build evidence bundle for a quiz generation request."""
    warnings: list[str] = []

    if preloaded_content is not None:
        title = preloaded_title or "Course Content"
        chunks = chunk_text(
            preloaded_content,
            node_id=str(request.content_node_id) if request.content_node_id else None,
        )
        return EvidenceBundle(
            title=title,
            content_text=preloaded_content,
            chunks=chunks,
            content_node_id=request.content_node_id,
            warnings=warnings,
        )

    if request.scope == "topic" and request.topic:
        search_chunks = await _hybrid_fallback(db, request.course_id, request.topic)
        combined = "\n\n".join(chunk.text for chunk in search_chunks)
        return EvidenceBundle(
            title=request.topic,
            content_text=combined,
            chunks=search_chunks,
            warnings=warnings,
        )

    if request.content_node_id:
        result = await db.execute(
            select(CourseContentTree).where(
                CourseContentTree.id == request.content_node_id,
                CourseContentTree.course_id == request.course_id,
            )
        )
        node = result.scalar_one_or_none()
        if not node:
            return EvidenceBundle(
                title="Unknown chapter",
                content_text="",
                content_node_id=request.content_node_id,
                warnings=["Content node not found."],
            )

        prepared = prepare_content_for_display(
            node.content or "",
            source_file=node.source_file or "",
        )
        notes = await _fetch_node_notes(db, user_id, request.course_id, node.id)

        parts: list[str] = []
        chunks: list[EvidenceChunk] = []
        if prepared.strip():
            parts.append(prepared)
            chunks.extend(
                chunk_text(prepared, node_id=str(node.id), source="content")
            )
        if notes:
            parts.append(f"## AI 笔记\n\n{notes}")
            chunks.extend(
                chunk_text(notes, node_id=str(node.id), source="notes")
            )

        combined = "\n\n".join(parts)
        if len(prepared.strip()) < SHORT_CONTENT_THRESHOLD:
            warnings.append(
                "本章原文较短，题目将结合 AI 笔记与相关检索内容。"
            )
            fallback = await _hybrid_fallback(
                db,
                request.course_id,
                node.title or "chapter concepts",
                limit=2,
            )
            for chunk in fallback:
                if chunk.text not in combined:
                    chunks.append(chunk)
                    combined += f"\n\n{chunk.text}"

        if not combined.strip():
            return EvidenceBundle(
                title=node.title or "Chapter",
                content_text="",
                content_node_id=node.id,
                warnings=["Chapter has no usable content."],
            )

        return EvidenceBundle(
            title=node.title or "Chapter",
            content_text=combined,
            chunks=chunks or chunk_text(combined, node_id=str(node.id)),
            content_node_id=node.id,
            warnings=warnings,
        )

    # Course-wide: caller handles per-node iteration; return empty placeholder
    return EvidenceBundle(
        title="Course",
        content_text="",
        warnings=["Course-wide retrieval requires per-node calls."],
    )


async def list_eligible_course_nodes(
    db: AsyncSession,
    course_id: uuid.UUID,
    *,
    max_nodes: int = 15,
) -> list[CourseContentTree]:
    result = await db.execute(
        select(CourseContentTree)
        .where(CourseContentTree.course_id == course_id)
        .where(CourseContentTree.content.isnot(None))
    )
    nodes = result.scalars().all()
    eligible = [
        n
        for n in nodes
        if n.content and len(n.content) > 100 and n.content_category not in INFO_CATEGORIES
    ]
    return eligible[:max_nodes]
