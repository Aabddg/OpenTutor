"""Tests for LOOM content-tree bootstrap (link-only / thin web imports)."""

import uuid
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock

import pytest

from services.loom_extraction import bootstrap_knowledge_nodes_from_content


def _content_node(*, course_id, title, content, parent_id=None, level=1):
    return SimpleNamespace(
        id=uuid.uuid4(),
        course_id=course_id,
        title=title,
        content=content,
        parent_id=parent_id,
        level=level,
        order_index=0,
        created_at=None,
    )


@pytest.mark.asyncio
async def test_bootstrap_creates_nodes_from_sections():
    course_id = uuid.uuid4()
    section = _content_node(
        course_id=course_id,
        title="Skill fundamentals",
        content="A" * 120,
        parent_id=uuid.uuid4(),
    )

    count_result = MagicMock()
    count_result.scalar.return_value = 0
    tree_result = MagicMock()
    scalars = MagicMock()
    scalars.all.return_value = [section]
    tree_result.scalars.return_value = scalars

    db = AsyncMock()
    db.execute = AsyncMock(side_effect=[count_result, tree_result])
    db.flush = AsyncMock()
    db.commit = AsyncMock()

    nodes = await bootstrap_knowledge_nodes_from_content(db, course_id)
    assert len(nodes) == 1
    assert nodes[0].name == "Skill fundamentals"
    assert nodes[0].metadata_["source"] == "content_bootstrap"
    db.commit.assert_awaited_once()


@pytest.mark.asyncio
async def test_bootstrap_skips_when_nodes_exist():
    course_id = uuid.uuid4()
    existing = SimpleNamespace(id=uuid.uuid4(), course_id=course_id, name="Existing")

    count_result = MagicMock()
    count_result.scalar.return_value = 1
    existing_result = MagicMock()
    scalars = MagicMock()
    scalars.all.return_value = [existing]
    existing_result.scalars.return_value = scalars

    db = AsyncMock()
    db.execute = AsyncMock(side_effect=[count_result, existing_result])

    nodes = await bootstrap_knowledge_nodes_from_content(db, course_id)
    assert nodes == [existing]
    db.commit.assert_not_awaited()
