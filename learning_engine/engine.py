"""Universal Learning Loop — 7-step state machine."""

from __future__ import annotations

import json
from dataclasses import asdict, dataclass, field
from datetime import date, datetime, timezone
from enum import Enum
from pathlib import Path
from typing import Any

_POLICIES_PATH = Path(__file__).resolve().parent / "policies" / "mastery.yaml"


def load_policies() -> dict[str, Any]:
    if not _POLICIES_PATH.is_file():
        return {}
    text = _POLICIES_PATH.read_text(encoding="utf-8")
    try:
        import yaml  # type: ignore

        return yaml.safe_load(text) or {}
    except ImportError:
        # Minimal fallback when PyYAML is not installed
        return {
            "mastery": {
                "consecutive_correct_required": 2,
                "min_quiz_accuracy": 0.8,
                "min_stability_days": 3.0,
                "block_next_concept_until_mastered": True,
            }
        }


class LoopStep(str, Enum):
    INIT = "init"
    DECOMPOSE = "decompose"
    TEACH = "teach"
    RETRIEVE = "retrieve"
    DIAGNOSE = "diagnose"
    SCHEDULE = "schedule"
    RECAP = "recap"


STEP_ORDER = list(LoopStep)


@dataclass
class ConceptState:
    id: str
    title: str
    practice_type: str = "concept"  # concept | procedure | application
    mastered: bool = False
    consecutive_correct: int = 0
    last_error_tag: str | None = None
    fsrs_stability: float = 0.0


@dataclass
class TopicState:
    id: str
    title: str
    priority: int = 1
    daily_minutes: int = 45
    deadline: str | None = None
    concepts: list[ConceptState] = field(default_factory=list)
    current_step: LoopStep = LoopStep.INIT
    current_concept_index: int = 0
    created_at: str = field(default_factory=lambda: datetime.now(timezone.utc).isoformat())


@dataclass
class DailyTask:
    kind: str  # review | learn | feynman
    topic_id: str
    concept_id: str | None
    title: str
    estimated_minutes: int


def _policy_int(policies: dict[str, Any], *keys: str, default: int) -> int:
    node: Any = policies
    for key in keys:
        if not isinstance(node, dict):
            return default
        node = node.get(key, {})
    return int(node) if isinstance(node, (int, float)) else default


class LearningEngine:
    """Topic-scoped 7-step learning loop executor."""

    def __init__(self, store_path: Path | None = None) -> None:
        self.store_path = store_path
        self.policies = load_policies()

    def _load_topics(self) -> dict[str, TopicState]:
        if not self.store_path or not self.store_path.is_file():
            return {}
        raw = json.loads(self.store_path.read_text(encoding="utf-8"))
        topics: dict[str, TopicState] = {}
        for tid, data in raw.get("topics", {}).items():
            concepts = [ConceptState(**c) for c in data.get("concepts", [])]
            topics[tid] = TopicState(
                id=data["id"],
                title=data["title"],
                priority=data.get("priority", 1),
                daily_minutes=data.get("daily_minutes", 45),
                deadline=data.get("deadline"),
                concepts=concepts,
                current_step=LoopStep(data.get("current_step", "init")),
                current_concept_index=data.get("current_concept_index", 0),
                created_at=data.get("created_at", datetime.now(timezone.utc).isoformat()),
            )
        return topics

    def get_topic(self, topic_id: str) -> TopicState | None:
        return self._load_topics().get(topic_id)

    def save_topics(self, topics: dict[str, TopicState]) -> None:
        if not self.store_path:
            return
        self.store_path.parent.mkdir(parents=True, exist_ok=True)
        payload = {
            "topics": {
                tid: {
                    **{k: v for k, v in asdict(t).items() if k != "concepts"},
                    "current_step": t.current_step.value,
                    "concepts": [asdict(c) for c in t.concepts],
                }
                for tid, t in topics.items()
            }
        }
        self.store_path.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")

    def create_topic(
        self,
        title: str,
        *,
        priority: int = 1,
        daily_minutes: int = 45,
        deadline: str | None = None,
        concept_titles: list[str] | None = None,
    ) -> TopicState:
        slug = title.strip().replace(" ", "-").lower()[:48]
        topic = TopicState(
            id=slug,
            title=title,
            priority=priority,
            daily_minutes=daily_minutes,
            deadline=deadline,
            current_step=LoopStep.DECOMPOSE if concept_titles else LoopStep.INIT,
        )
        if concept_titles:
            topic.concepts = [
                ConceptState(id=f"{slug}-{i}", title=ct) for i, ct in enumerate(concept_titles)
            ]
            topic.current_step = LoopStep.TEACH
        topics = self._load_topics()
        topics[topic.id] = topic
        self.save_topics(topics)
        return topic

    def current_concept(self, topic: TopicState) -> ConceptState | None:
        if not topic.concepts:
            return None
        idx = min(topic.current_concept_index, len(topic.concepts) - 1)
        return topic.concepts[idx]

    def record_quiz_result(
        self, topic_id: str, concept_id: str, *, correct: bool, error_tag: str | None = None
    ) -> TopicState:
        topics = self._load_topics()
        topic = topics[topic_id]
        required = _policy_int(self.policies, "mastery", "consecutive_correct_required", default=2)
        min_stability = float(self.policies.get("mastery", {}).get("min_stability_days", 3.0))

        for concept in topic.concepts:
            if concept.id != concept_id:
                continue
            if correct:
                concept.consecutive_correct += 1
                concept.last_error_tag = None
                if concept.consecutive_correct >= required and concept.fsrs_stability >= min_stability:
                    concept.mastered = True
                    topic.current_concept_index = min(
                        topic.current_concept_index + 1, max(len(topic.concepts) - 1, 0)
                    )
                    topic.current_step = LoopStep.TEACH
                else:
                    topic.current_step = LoopStep.SCHEDULE
            else:
                concept.consecutive_correct = 0
                concept.last_error_tag = error_tag or "concept_gap"
                concept.mastered = False
                topic.current_step = LoopStep.DIAGNOSE
            break

        if topic.concepts and all(c.mastered for c in topic.concepts):
            topic.current_step = LoopStep.RECAP

        topics[topic_id] = topic
        self.save_topics(topics)
        return topic

    def generate_daily_tasks(
        self,
        *,
        due_reviews: list[dict[str, Any]] | None = None,
        max_minutes: int | None = None,
    ) -> list[DailyTask]:
        topics = self._load_topics()
        tasks: list[DailyTask] = []
        budget = max_minutes or 60

        for item in due_reviews or []:
            tasks.append(
                DailyTask(
                    kind="review",
                    topic_id=item.get("topic_id", ""),
                    concept_id=item.get("concept_id"),
                    title=item.get("title", "到期复习"),
                    estimated_minutes=5,
                )
            )

        sorted_topics = sorted(topics.values(), key=lambda t: (t.priority, t.deadline or "9999"))
        for topic in sorted_topics:
            concept = self.current_concept(topic)
            if concept and not concept.mastered:
                tasks.append(
                    DailyTask(
                        kind="learn",
                        topic_id=topic.id,
                        concept_id=concept.id,
                        title=f"继续 {topic.title}：{concept.title}",
                        estimated_minutes=min(topic.daily_minutes, 30),
                    )
                )
                break

        # Trim to budget
        total = 0
        trimmed: list[DailyTask] = []
        for task in tasks:
            if total + task.estimated_minutes > budget:
                break
            trimmed.append(task)
            total += task.estimated_minutes
        return trimmed

    def step_prompt(self, step: LoopStep) -> str:
        from .prompts import STEP_PROMPTS

        return STEP_PROMPTS.get(step.value, "")
