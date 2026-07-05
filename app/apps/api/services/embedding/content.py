"""Batch embedding for content tree nodes.

Called after ingestion to pre-compute vector embeddings
for hybrid search.
"""

import uuid
import logging

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from models.content import CourseContentTree
from models.ingestion import IngestionJob
from services.embedding.registry import get_embedding_provider, is_noop_provider
from services.ingestion.pipeline import _set_job_phase

logger = logging.getLogger(__name__)

BATCH_SIZE = 200


async def _update_embed_progress(
    db: AsyncSession,
    job_id: uuid.UUID,
    *,
    embedded: int,
    total: int,
) -> None:
    if total <= 0:
        return
    job = await db.get(IngestionJob, job_id)
    if not job or job.status != "embedding":
        return
    # Map embedding work into the 90–99% band; completion handler sets 100%.
    progress = 90 + min(9, int((embedded / total) * 9))
    _set_job_phase(
        job,
        status="embedding",
        progress_percent=progress,
        embedding_status="running",
        nodes_created=job.nodes_created,
    )
    await db.commit()


async def embed_course_content(
    db: AsyncSession,
    course_id: uuid.UUID,
    *,
    job_id: uuid.UUID | None = None,
) -> int:
    """Pre-compute embeddings for all un-embedded content tree nodes in a course.

    Returns the number of nodes embedded.
    Skips immediately if the embedding provider is a no-op (embeddings disabled).
    """
    # Fast path: if embeddings are disabled, skip entirely without querying DB
    if is_noop_provider():
        logger.debug(
            "Skipping content embedding for course %s (embeddings disabled)", course_id
        )
        return 0

    result = await db.execute(
        select(CourseContentTree)
        .where(
            CourseContentTree.course_id == course_id,
            CourseContentTree.embedding.is_(None),
            CourseContentTree.content.isnot(None),
        )
    )
    nodes = result.scalars().all()

    if not nodes:
        return 0

    try:
        provider = get_embedding_provider()
    except RuntimeError as e:
        logger.debug(f"Skipping content embedding: {e}")
        return 0

    total = len(nodes)
    count = 0
    for i in range(0, len(nodes), BATCH_SIZE):
        batch = nodes[i : i + BATCH_SIZE]
        texts = [f"{n.title}\n{n.content}" for n in batch]

        try:
            embeddings = await provider.embed_batch(texts)
            for node, emb in zip(batch, embeddings):
                node.embedding = emb
                count += 1
            if job_id is not None:
                await _update_embed_progress(db, job_id, embedded=count, total=total)
        except (ConnectionError, TimeoutError, RuntimeError, ValueError, OSError) as exc:
            logger.exception("Batch embedding failed for course %s: %s", course_id, exc)
            continue

    await db.flush()
    logger.info(f"Embedded {count} content nodes for course {course_id}")
    return count
