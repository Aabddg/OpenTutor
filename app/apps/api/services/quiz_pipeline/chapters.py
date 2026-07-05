"""List homepage-visible chapter nodes for quiz generation (mirrors web content-tree-nav)."""

from __future__ import annotations

import uuid
from collections import defaultdict

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from models.content import CourseContentTree, INFO_CATEGORIES


def _is_outline_title(title: str) -> bool:
    cleaned = title.strip()
    return "课程大纲" in cleaned or cleaned == "大纲"


def _is_module_container(node: CourseContentTree, children: list[CourseContentTree]) -> bool:
    title = (node.title or "").strip()
    if not title.startswith("模块"):
        return False
    content_len = len((node.content or "").strip())
    return len(children) > 0 and content_len < 120


def _is_navigable_chapter_unit(node: CourseContentTree, children: list[CourseContentTree]) -> bool:
    if _is_outline_title(node.title or ""):
        return False
    if _is_module_container(node, children):
        return False
    if children:
        return False
    return bool((node.content or "").strip())


def _children_map(nodes: list[CourseContentTree]) -> dict[uuid.UUID | None, list[CourseContentTree]]:
    grouped: dict[uuid.UUID | None, list[CourseContentTree]] = defaultdict(list)
    for node in nodes:
        grouped[node.parent_id].append(node)
    for items in grouped.values():
        items.sort(key=lambda item: item.order_index)
    return grouped


def collect_navigable_chapters_from_nodes(nodes: list[CourseContentTree]) -> list[CourseContentTree]:
    if not nodes:
        return []

    by_parent = _children_map(nodes)
    roots = by_parent.get(None, [])
    if len(roots) == 1 and len(by_parent.get(roots[0].id, [])) >= 2:
        root_children = by_parent.get(roots[0].id, [])
        outline = next((c for c in root_children if _is_outline_title(c.title or "")), None)
        modules = [
            c
            for c in root_children
            if c is not outline and _is_module_container(c, by_parent.get(c.id, []))
        ]
        if outline or modules:
            chapters: list[CourseContentTree] = []
            for mod in modules:
                for item in by_parent.get(mod.id, []):
                    if _is_navigable_chapter_unit(item, by_parent.get(item.id, [])):
                        chapters.append(item)
            if chapters:
                return chapters

    chapters: list[CourseContentTree] = []

    def walk(parent_id: uuid.UUID | None) -> None:
        for node in by_parent.get(parent_id, []):
            kids = by_parent.get(node.id, [])
            if _is_outline_title(node.title or ""):
                continue
            if _is_module_container(node, kids):
                walk(node.id)
                continue
            if _is_navigable_chapter_unit(node, kids):
                chapters.append(node)
                continue
            if kids:
                walk(node.id)

    if len(roots) == 1:
        walk(roots[0].id)
    else:
        walk(None)
    return chapters


async def list_navigable_chapters(
    db: AsyncSession,
    course_id: uuid.UUID,
) -> list[CourseContentTree]:
    """Load course tree and return chapter nodes visible on the homepage."""
    result = await db.execute(
        select(CourseContentTree)
        .where(CourseContentTree.course_id == course_id)
        .order_by(CourseContentTree.order_index)
    )
    nodes = list(result.scalars().all())
    return collect_navigable_chapters_from_nodes(nodes)
