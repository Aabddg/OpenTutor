"""Learning Engine + Vault Bridge API (项目 B 缝合扩展)."""

from __future__ import annotations

import sys
import uuid
from pathlib import Path
from typing import Any
from urllib.parse import quote

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession

from config import settings
from database import get_db
from models.content import CourseContentTree
from models.course import Course
from services.auth.dependency import get_current_user
from models.user import User

router = APIRouter()


def _project_root() -> Path:
    return settings.personal_learning_root_path


def _ensure_packages_on_path() -> None:
    root = str(_project_root())
    if root not in sys.path:
        sys.path.insert(0, root)


_ensure_packages_on_path()

from learning_engine import LearningEngine, LoopStep  # noqa: E402
from vault_bridge import FSRSQueue, VaultBridge  # noqa: E402


def _vault_path() -> Path:
    raw = (settings.obsidian_vault_path or "").strip()
    if not raw:
        raw = str(_project_root() / "vault")
    return Path(raw).expanduser()


def _vault_configured_source() -> str:
    return "env" if (settings.obsidian_vault_path or "").strip() else "default"


def _obsidian_uri(vault_path: Path) -> str | None:
    if not vault_path.is_dir():
        return None
    return f"obsidian://open?path={quote(str(vault_path.resolve()), safe='')}"


def _engine() -> LearningEngine:
    vault = _vault_path()
    store = vault / ".learning" / "engine-state.json"
    return LearningEngine(store_path=store)


class CreateTopicBody(BaseModel):
    title: str
    priority: int = 1
    daily_minutes: int = 45
    deadline: str | None = None
    concept_titles: list[str] | None = None


class QuizResultBody(BaseModel):
    topic_id: str
    concept_id: str
    correct: bool
    error_tag: str | None = None


class ReviewBody(BaseModel):
    card_id: str
    rating: int = Field(ge=1, le=4)


@router.get("/health")
async def learning_health() -> dict[str, Any]:
    bridge = VaultBridge(_vault_path())
    status = bridge.inspect_status(configured_source=_vault_configured_source())
    return {
        "status": "ok" if status["status"] != "path_missing" else "degraded",
        "vault": status["vault_path"],
        "vault_status": status["status"],
    }


@router.get("/vault/status")
async def vault_status() -> dict[str, Any]:
    bridge = VaultBridge(_vault_path())
    payload = bridge.inspect_status(configured_source=_vault_configured_source())
    payload["obsidian_uri"] = _obsidian_uri(_vault_path())
    return payload


@router.post("/vault/sync")
async def sync_vault() -> dict[str, Any]:
    bridge = VaultBridge(_vault_path())
    return bridge.index_all()


@router.get("/vault/topics")
async def list_vault_topics() -> dict[str, Any]:
    bridge = VaultBridge(_vault_path())
    return bridge.sync_topics_index()


@router.post("/vault/import-course/{topic_slug}")
async def import_vault_topic_as_course(
    topic_slug: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    """Import a Vault Topic into OpenTutor Course + Learning Engine (dual-track sync)."""
    bridge = VaultBridge(_vault_path())
    folder = bridge.topics_dir / topic_slug
    if not folder.is_dir():
        raise HTTPException(status_code=404, detail=f"Vault topic not found: {topic_slug}")

    concepts = bridge.extract_concepts_from_folder(folder)
    concept_titles = [c.title for c in concepts] or [topic_slug]
    bridge.write_concepts(topic_slug, concepts)

    engine = _engine()
    topic = engine.create_topic(
        topic_slug,
        concept_titles=concept_titles,
    )

    course = Course(
        user_id=user.id,
        name=topic_slug,
        description=f"Imported from Obsidian vault topic `{topic_slug}`",
        metadata_={"vault_topic_slug": topic_slug, "learning_engine_topic_id": topic.id},
    )
    db.add(course)
    await db.flush()

    order_index = 0
    for md in sorted(folder.rglob("*.md")):
        text = md.read_text(encoding="utf-8", errors="replace")
        rel = str(md.relative_to(_vault_path()))
        node = CourseContentTree(
            id=uuid.uuid4(),
            course_id=course.id,
            parent_id=None,
            title=md.stem,
            level=0,
            order_index=order_index,
            content=text,
            source_file=rel,
            source_type="vault_import",
        )
        db.add(node)
        order_index += 1

    await db.commit()
    await db.refresh(course)

    return {
        "course_id": str(course.id),
        "course_name": course.name,
        "learning_engine_topic_id": topic.id,
        "concept_count": len(concept_titles),
    }


@router.get("/daily-tasks")
async def daily_tasks(max_minutes: int = 60) -> dict[str, Any]:
    vault = _vault_path()
    queue = FSRSQueue(vault / ".learning")
    due = [
        {
            "topic_id": c.get("topic_id", ""),
            "concept_id": c.get("concept_id"),
            "title": c.get("front", "复习"),
        }
        for c in queue.due_cards()
    ]
    engine = _engine()
    tasks = engine.generate_daily_tasks(due_reviews=due, max_minutes=max_minutes)
    return {
        "tasks": [
            {
                "kind": t.kind,
                "topic_id": t.topic_id,
                "concept_id": t.concept_id,
                "title": t.title,
                "estimated_minutes": t.estimated_minutes,
            }
            for t in tasks
        ]
    }


@router.post("/topics")
async def create_topic(body: CreateTopicBody) -> dict[str, Any]:
    engine = _engine()
    topic = engine.create_topic(
        body.title,
        priority=body.priority,
        daily_minutes=body.daily_minutes,
        deadline=body.deadline,
        concept_titles=body.concept_titles,
    )
    return {
        "id": topic.id,
        "title": topic.title,
        "current_step": topic.current_step.value,
        "concepts": [{"id": c.id, "title": c.title} for c in topic.concepts],
    }


@router.get("/topics/{topic_id}")
async def get_topic(topic_id: str) -> dict[str, Any]:
    engine = _engine()
    topic = engine.get_topic(topic_id)
    if topic is None:
        raise HTTPException(status_code=404, detail="Topic not found")
    concept = engine.current_concept(topic)
    return {
        "id": topic.id,
        "title": topic.title,
        "current_step": topic.current_step.value,
        "step_prompt": engine.step_prompt(topic.current_step),
        "current_concept": {"id": concept.id, "title": concept.title} if concept else None,
        "concepts": [
            {
                "id": c.id,
                "title": c.title,
                "mastered": c.mastered,
                "consecutive_correct": c.consecutive_correct,
            }
            for c in topic.concepts
        ],
    }


@router.post("/quiz-result")
async def record_quiz_result(body: QuizResultBody) -> dict[str, Any]:
    engine = _engine()
    try:
        topic = engine.record_quiz_result(
            body.topic_id, body.concept_id, correct=body.correct, error_tag=body.error_tag
        )
    except KeyError as exc:
        raise HTTPException(status_code=404, detail="Topic not found") from exc
    concept = engine.current_concept(topic)
    return {
        "topic_id": topic.id,
        "current_step": topic.current_step.value,
        "current_concept": {"id": concept.id, "title": concept.title} if concept else None,
    }


@router.get("/loop-steps")
async def loop_steps() -> dict[str, Any]:
    return {
        "steps": [{"id": s.value, "prompt": LearningEngine().step_prompt(s)} for s in LoopStep],
    }


@router.get("/reviews/due")
async def reviews_due() -> dict[str, Any]:
    queue = FSRSQueue(_vault_path() / ".learning")
    return {"cards": queue.due_cards()}


@router.post("/reviews/submit")
async def submit_review(body: ReviewBody) -> dict[str, Any]:
    queue = FSRSQueue(_vault_path() / ".learning")
    updated = queue.review(body.card_id, body.rating)
    if not updated:
        raise HTTPException(status_code=404, detail="Card not found")
    return {"card": updated}
