"""Chat-derived learning gaps: extract, store, schedule, and review."""

from __future__ import annotations

import json
import logging
import re
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any

from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from libs.datetime_utils import utcnow as _utcnow
from models.learning_gap import LearningGap
from services.memory.pipeline import generate_embedding
from services.search.compat import cosine_similarity
from services.spaced_repetition.fsrs import FSRSCard, review_card

logger = logging.getLogger(__name__)

MIN_CONFIDENCE = 0.6
MAX_GAPS_PER_TURN = 2
DEDUP_SIMILARITY = 0.85

VALID_REVIEW_MODES = {"flashcard", "dynamic_quiz", "feynman"}
VALID_GAP_TYPES = {"terminology", "conceptual", "procedural", "application"}

GAP_EXTRACTION_PROMPT = """You analyze tutoring conversations to find genuine knowledge gaps worth spaced review.

Only flag items where the student clearly did NOT understand something (explicit confusion, wrong mental model, or a question revealing a gap).
Skip: greetings, navigation, "generate quiz", scheduling, thanks, or questions already fully resolved with no lingering confusion.

Classify review_mode:
- flashcard: terms, definitions, single facts (e.g. "What is ASCII?")
- dynamic_quiz: multi-step, applied, boundary cases (probability, algorithms, code logic)
- feynman: requires why/how/relationship understanding (e.g. "Why FSRS instead of SM-2?")

Output ONLY valid JSON:
{
  "gaps": [
    {
      "should_review": true,
      "gap_summary": "one sentence: what they don't understand",
      "answer_anchor": "concise correct answer or key points (under 200 words)",
      "review_mode": "flashcard|dynamic_quiz|feynman",
      "gap_type": "terminology|conceptual|procedural|application",
      "confidence": 0.0-1.0,
      "reason": "brief why this is a gap"
    }
  ]
}
If no gap, output: {"gaps": []}
Maximum 2 gaps per turn."""


def _normalize_review_mode(value: str | None) -> str:
    mode = (value or "flashcard").strip().lower()
    return mode if mode in VALID_REVIEW_MODES else "flashcard"


def _normalize_gap_type(value: str | None) -> str:
    gap_type = (value or "conceptual").strip().lower()
    return gap_type if gap_type in VALID_GAP_TYPES else "conceptual"


def _word_overlap(a: str, b: str) -> float:
    words_a = set(re.findall(r"[\w\u4e00-\u9fff]+", a.lower()))
    words_b = set(re.findall(r"[\w\u4e00-\u9fff]+", b.lower()))
    if not words_a or not words_b:
        return 0.0
    return len(words_a & words_b) / max(len(words_a | words_b), 1)


async def _find_duplicate_gap(
    db: AsyncSession,
    user_id: uuid.UUID,
    course_id: uuid.UUID,
    gap_summary: str,
    embedding: list[float] | None,
) -> LearningGap | None:
    result = await db.execute(
        select(LearningGap).where(
            LearningGap.user_id == user_id,
            LearningGap.course_id == course_id,
            LearningGap.status.in_(("pending", "active")),
        ).limit(50)
    )
    for existing in result.scalars().all():
        if _word_overlap(existing.gap_summary, gap_summary) >= 0.6:
            return existing
        if embedding and existing.metadata_json:
            existing_emb = existing.metadata_json.get("embedding")
            if isinstance(existing_emb, list) and len(existing_emb) == len(embedding):
                if cosine_similarity(embedding, existing_emb) >= DEDUP_SIMILARITY:
                    return existing
    return None


def _initial_review_time(confidence: float) -> datetime:
    now = _utcnow()
    if confidence >= 0.85:
        return now
    return now + timedelta(hours=4)


def _gap_to_fsrs_card(gap: LearningGap) -> FSRSCard:
    return FSRSCard(
        difficulty=gap.fsrs_difficulty,
        stability=gap.fsrs_stability,
        reps=gap.fsrs_reps,
        lapses=gap.fsrs_lapses,
        last_review=gap.last_reviewed_at,
        due=gap.next_review_at,
        state=gap.fsrs_state,
    )


def _apply_fsrs_to_gap(gap: LearningGap, rating: int, now: datetime | None = None) -> None:
    now = now or _utcnow()
    card = _gap_to_fsrs_card(gap)
    updated, _log = review_card(card, rating, now)
    gap.fsrs_difficulty = updated.difficulty
    gap.fsrs_stability = updated.stability
    gap.fsrs_reps = updated.reps
    gap.fsrs_lapses = updated.lapses
    gap.fsrs_state = updated.state
    gap.next_review_at = updated.due
    gap.interval_days = max(1, round(updated.stability)) if updated.stability > 0 else 0
    gap.last_reviewed_at = now
    gap.review_count += 1
    if rating >= 3:
        gap.mastery_score = min(1.0, gap.mastery_score + 0.15)
    else:
        gap.mastery_score = max(0.0, gap.mastery_score - 0.2)
    if gap.mastery_score >= 0.85 and gap.review_count >= 2:
        gap.status = "mastered"


async def parse_gap_extraction_response(raw: str) -> list[dict[str, Any]]:
    from libs.text_utils import strip_code_fences

    text = strip_code_fences(raw).strip()
    try:
        payload = json.loads(text)
    except json.JSONDecodeError:
        match = re.search(r"\{[\s\S]*\}", text)
        if not match:
            return []
        payload = json.loads(match.group())
    gaps = payload.get("gaps") if isinstance(payload, dict) else None
    if not isinstance(gaps, list):
        return []
    return [g for g in gaps if isinstance(g, dict)]


async def extract_chat_gaps_llm(
    user_message: str,
    assistant_response: str,
    *,
    intent: str | None = None,
) -> list[dict[str, Any]]:
    if not user_message.strip() or not assistant_response.strip():
        return []
    if len(user_message.strip()) < 8:
        return []

    user_block = (
        f"Student message:\n{user_message[:1500]}\n\n"
        f"Tutor response:\n{assistant_response[:2000]}\n"
    )
    if intent:
        user_block += f"\nIntent: {intent}\n"

    try:
        from services.llm.router import get_llm_client

        client = get_llm_client("fast")
        raw, _ = await client.extract(
            "You extract knowledge gaps for spaced repetition review.",
            f"{GAP_EXTRACTION_PROMPT}\n\n{user_block}",
        )
        candidates = await parse_gap_extraction_response(raw)
    except (ConnectionError, TimeoutError, ValueError, RuntimeError, ImportError) as exc:
        logger.warning("Chat gap extraction failed: %s", exc)
        return []

    filtered: list[dict[str, Any]] = []
    for item in candidates[:MAX_GAPS_PER_TURN]:
        if not item.get("should_review"):
            continue
        confidence = float(item.get("confidence") or 0)
        if confidence < MIN_CONFIDENCE:
            continue
        summary = str(item.get("gap_summary") or "").strip()
        anchor = str(item.get("answer_anchor") or "").strip()
        if len(summary) < 6 or len(anchor) < 6:
            continue
        filtered.append(item)
    return filtered


async def store_chat_gap(
    db: AsyncSession,
    *,
    user_id: uuid.UUID,
    course_id: uuid.UUID,
    user_question: str,
    gap_summary: str,
    answer_anchor: str,
    review_mode: str = "flashcard",
    gap_type: str = "conceptual",
    confidence: float = 0.7,
    source_message_id: uuid.UUID | None = None,
    content_node_id: uuid.UUID | None = None,
    metadata: dict[str, Any] | None = None,
) -> LearningGap | None:
    embedding = await generate_embedding(gap_summary)
    duplicate = await _find_duplicate_gap(db, user_id, course_id, gap_summary, embedding)
    if duplicate:
        duplicate.confidence = max(duplicate.confidence, confidence)
        duplicate.answer_anchor = answer_anchor[:4000]
        meta = dict(duplicate.metadata_json or {})
        meta["merged_count"] = int(meta.get("merged_count") or 0) + 1
        if metadata:
            meta.update(metadata)
        duplicate.metadata_json = meta
        await db.flush()
        return duplicate

    now = _utcnow()
    gap = LearningGap(
        user_id=user_id,
        course_id=course_id,
        source_message_id=source_message_id,
        content_node_id=content_node_id,
        user_question=user_question[:2000],
        gap_summary=gap_summary[:1000],
        answer_anchor=answer_anchor[:4000],
        review_mode=_normalize_review_mode(review_mode),
        gap_type=_normalize_gap_type(gap_type),
        confidence=confidence,
        status="active",
        next_review_at=_initial_review_time(confidence),
        metadata_json={
            **(metadata or {}),
            **({"embedding": embedding} if embedding else {}),
        },
        created_at=now,
        updated_at=now,
    )
    db.add(gap)
    await db.flush()
    logger.info(
        "Stored learning gap mode=%s course=%s summary=%.60s",
        gap.review_mode, course_id, gap_summary,
    )
    return gap


async def store_gaps_from_flush_items(
    db: AsyncSession,
    *,
    user_id: uuid.UUID,
    course_id: uuid.UUID,
    items: list[dict[str, Any]],
) -> int:
    stored = 0
    for item in items:
        if item.get("category") != "knowledge_gap":
            continue
        content = str(item.get("content") or "").strip()
        if len(content) < 10:
            continue
        importance = float(item.get("importance") or 0.5)
        if importance < 0.5:
            continue
        gap = await store_chat_gap(
            db,
            user_id=user_id,
            course_id=course_id,
            user_question=content[:500],
            gap_summary=content[:1000],
            answer_anchor=content[:2000],
            review_mode="flashcard",
            gap_type="conceptual",
            confidence=min(0.95, 0.55 + importance * 0.4),
            metadata={"source": "memory_flush"},
        )
        if gap:
            stored += 1
    return stored


async def extract_and_store_chat_gaps(
    db: AsyncSession,
    *,
    user_id: uuid.UUID,
    course_id: uuid.UUID,
    user_message: str,
    assistant_response: str,
    intent: str | None = None,
    source_message_id: uuid.UUID | None = None,
    tab_context: dict | None = None,
) -> list[LearningGap]:
    items = await extract_chat_gaps_llm(
        user_message, assistant_response, intent=intent,
    )
    if not items:
        return []

    content_node_id = None
    if tab_context and tab_context.get("content_node_id"):
        try:
            content_node_id = uuid.UUID(str(tab_context["content_node_id"]))
        except (TypeError, ValueError):
            pass

    stored: list[LearningGap] = []
    for item in items:
        gap = await store_chat_gap(
            db,
            user_id=user_id,
            course_id=course_id,
            user_question=user_message,
            gap_summary=str(item.get("gap_summary") or ""),
            answer_anchor=str(item.get("answer_anchor") or ""),
            review_mode=str(item.get("review_mode") or "flashcard"),
            gap_type=str(item.get("gap_type") or "conceptual"),
            confidence=float(item.get("confidence") or 0.7),
            source_message_id=source_message_id,
            content_node_id=content_node_id,
            metadata={"reason": item.get("reason"), "source": "chat_post_process"},
        )
        if gap:
            stored.append(gap)
    return stored


def serialize_learning_gap(gap: LearningGap) -> dict[str, Any]:
    now = _utcnow()
    due = gap.next_review_at
    is_due = due is not None and due <= now
    return {
        "id": str(gap.id),
        "course_id": str(gap.course_id),
        "user_question": gap.user_question,
        "gap_summary": gap.gap_summary,
        "answer_anchor": gap.answer_anchor,
        "review_mode": gap.review_mode,
        "gap_type": gap.gap_type,
        "confidence": gap.confidence,
        "status": gap.status,
        "review_count": gap.review_count,
        "mastery_score": gap.mastery_score,
        "next_review_at": gap.next_review_at.isoformat() if gap.next_review_at else None,
        "is_due": is_due,
        "created_at": gap.created_at.isoformat() if gap.created_at else None,
    }


async def list_chat_gaps(
    db: AsyncSession,
    user_id: uuid.UUID,
    course_id: uuid.UUID,
    *,
    status: str | None = None,
    limit: int = 50,
) -> list[LearningGap]:
    query = select(LearningGap).where(
        LearningGap.user_id == user_id,
        LearningGap.course_id == course_id,
    )
    if status:
        query = query.where(LearningGap.status == status)
    else:
        query = query.where(LearningGap.status.in_(("pending", "active")))
    query = query.order_by(LearningGap.next_review_at.asc().nullsfirst(), LearningGap.created_at.desc())
    query = query.limit(limit)
    result = await db.execute(query)
    return list(result.scalars().all())


async def _promote_due_pending_gaps(
    db: AsyncSession,
    user_id: uuid.UUID,
    course_id: uuid.UUID | None = None,
) -> int:
    """Promote legacy pending gaps to active once their review time arrives."""
    now = _utcnow()
    query = select(LearningGap).where(
        LearningGap.user_id == user_id,
        LearningGap.status == "pending",
        LearningGap.next_review_at.isnot(None),
        LearningGap.next_review_at <= now,
    )
    if course_id:
        query = query.where(LearningGap.course_id == course_id)
    result = await db.execute(query)
    promoted = 0
    for gap in result.scalars().all():
        gap.status = "active"
        promoted += 1
    if promoted:
        await db.flush()
    return promoted


def _is_gap_due(gap: LearningGap, now: datetime) -> bool:
    if gap.status not in ("pending", "active"):
        return False
    if gap.next_review_at is None:
        return gap.status == "active"
    return gap.next_review_at <= now


async def get_chat_gap_stats(
    db: AsyncSession,
    user_id: uuid.UUID,
    course_id: uuid.UUID,
) -> dict[str, int]:
    await _promote_due_pending_gaps(db, user_id, course_id)
    base = select(LearningGap).where(
        LearningGap.user_id == user_id,
        LearningGap.course_id == course_id,
    )
    now = _utcnow()
    all_result = await db.execute(base)
    all_gaps = list(all_result.scalars().all())
    due = sum(1 for g in all_gaps if _is_gap_due(g, now))
    return {
        "total_active": sum(1 for g in all_gaps if g.status in ("pending", "active")),
        "due_count": due,
        "mastered": sum(1 for g in all_gaps if g.status == "mastered"),
        "pending": sum(1 for g in all_gaps if g.status == "pending"),
    }


async def get_due_chat_gaps(
    db: AsyncSession,
    user_id: uuid.UUID,
    course_id: uuid.UUID | None = None,
    *,
    max_items: int = 20,
) -> list[LearningGap]:
    await _promote_due_pending_gaps(db, user_id, course_id)
    now = _utcnow()
    query = select(LearningGap).where(
        LearningGap.user_id == user_id,
        LearningGap.status.in_(("pending", "active")),
        or_(LearningGap.next_review_at.is_(None), LearningGap.next_review_at <= now),
    )
    if course_id:
        query = query.where(LearningGap.course_id == course_id)
    query = query.order_by(LearningGap.next_review_at.asc().nullsfirst()).limit(max_items)
    result = await db.execute(query)
    return list(result.scalars().all())


async def get_learning_gap_or_404(
    db: AsyncSession,
    gap_id: uuid.UUID,
    user_id: uuid.UUID,
) -> LearningGap:
    from libs.exceptions import NotFoundError

    result = await db.execute(
        select(LearningGap).where(LearningGap.id == gap_id, LearningGap.user_id == user_id)
    )
    gap = result.scalar_one_or_none()
    if not gap:
        raise NotFoundError("Learning gap not found")
    return gap


async def submit_flashcard_review(
    db: AsyncSession,
    gap: LearningGap,
    rating: int,
) -> LearningGap:
    rating = max(1, min(4, rating))
    _apply_fsrs_to_gap(gap, rating)
    await db.flush()
    return gap


async def generate_dynamic_quiz_for_gap(
    db: AsyncSession,
    user_id: uuid.UUID,
    gap: LearningGap,
) -> dict[str, Any]:
    from services.quiz_pipeline.generator import generate_questions_raw
    from services.quiz_pipeline.quality import prepare_question_batch
    from services.quiz_pipeline.retriever import retrieve_evidence
    from services.quiz_pipeline.types import EvidenceBundle, QuizGenerationRequest

    request = QuizGenerationRequest(
        course_id=gap.course_id,
        scope="topic",
        topic=gap.gap_summary,
        max_questions=1,
        archive_existing=False,
    )
    evidence = await retrieve_evidence(db, user_id, request)
    if not evidence.content_text.strip():
        evidence = EvidenceBundle(
            title=gap.gap_summary,
            content_text=gap.answer_anchor,
            chunks=[],
        )
    else:
        evidence = EvidenceBundle(
            title=gap.gap_summary,
            content_text=f"{gap.answer_anchor}\n\n{evidence.content_text}",
            chunks=evidence.chunks,
        )

    raw = await generate_questions_raw(evidence, request)
    from services.practice.annotation import parse_question_array

    questions = parse_question_array(raw)
    if not questions:
        return {
            "question_type": "short_answer",
            "question": f"请解释：{gap.gap_summary}",
            "options": None,
            "correct_answer": gap.answer_anchor[:500],
        }
    prepared = await prepare_question_batch(
        questions=questions,
        title=evidence.title,
        evidence=evidence,
        allow_repair=False,
    )
    q = prepared.questions[0] if prepared.questions else questions[0]
    return {
        "question_type": q.get("question_type", "short_answer"),
        "question": q.get("question", gap.gap_summary),
        "options": q.get("options"),
        "correct_answer": q.get("correct_answer", gap.answer_anchor[:500]),
    }


async def grade_dynamic_quiz_answer(
    gap: LearningGap,
    user_answer: str,
    correct_answer: str,
) -> tuple[bool, str]:
    if not user_answer.strip():
        return False, "请提供答案"
    ua = user_answer.strip().lower()
    ca = correct_answer.strip().lower()
    if ua == ca or (len(ca) > 10 and ca in ua):
        return True, "回答正确"
    try:
        from services.llm.router import get_llm_client

        client = get_llm_client("fast")
        prompt = (
            f"Question context: {gap.gap_summary}\n"
            f"Reference answer: {correct_answer[:800]}\n"
            f"Student answer: {user_answer[:800]}\n\n"
            "Is the student answer substantially correct? Reply JSON: "
            '{"correct": true|false, "feedback": "one sentence in Chinese"}'
        )
        raw, _ = await client.extract("You grade short quiz answers.", prompt)
        from libs.text_utils import strip_code_fences

        data = json.loads(strip_code_fences(raw))
        correct = bool(data.get("correct"))
        feedback = str(data.get("feedback") or ("正确" if correct else "还需加强理解"))
        return correct, feedback
    except (ConnectionError, TimeoutError, ValueError, RuntimeError, json.JSONDecodeError, ImportError):
        overlap = _word_overlap(user_answer, correct_answer)
        ok = overlap >= 0.35
        return ok, "回答正确" if ok else "与参考答案差距较大，建议再复习"


async def grade_feynman_explanation(
    gap: LearningGap,
    explanation: str,
) -> tuple[str, str]:
    """Returns level: understood | partial | failed."""
    if not explanation.strip():
        return "failed", "请先尝试用自己的话解释"
    try:
        from services.llm.router import get_llm_client

        client = get_llm_client("fast")
        prompt = (
            f"Concept: {gap.gap_summary}\n"
            f"Reference: {gap.answer_anchor[:1000]}\n"
            f"Student explanation: {explanation[:1500]}\n\n"
            "Grade understanding. Reply JSON only: "
            '{"level": "understood|partial|failed", "feedback": "2-3 sentences in Chinese"}'
        )
        raw, _ = await client.extract("You grade Feynman explanations.", prompt)
        from libs.text_utils import strip_code_fences

        data = json.loads(strip_code_fences(raw))
        level = str(data.get("level") or "partial").lower()
        if level not in ("understood", "partial", "failed"):
            level = "partial"
        feedback = str(data.get("feedback") or "")
        return level, feedback
    except (ConnectionError, TimeoutError, ValueError, RuntimeError, json.JSONDecodeError, ImportError):
        overlap = _word_overlap(explanation, gap.answer_anchor)
        if overlap >= 0.4:
            return "understood", "解释涵盖了主要要点"
        if overlap >= 0.2:
            return "partial", "部分正确，还可以更完整"
        return "failed", "解释与核心要点差距较大"


def feynman_level_to_rating(level: str) -> int:
    return {"understood": 4, "partial": 2, "failed": 1}.get(level, 2)


async def merge_comprehension_gaps_into_concept_map(
    db: AsyncSession,
    user_id: uuid.UUID,
    course_id: uuid.UUID,
    concept_map: dict[str, dict[str, Any]],
) -> None:
    """Merge comprehension-probe learning gaps into a misconception concept_map."""
    result = await db.execute(
        select(LearningGap).where(
            LearningGap.user_id == user_id,
            LearningGap.course_id == course_id,
            LearningGap.status.in_(("pending", "active")),
        )
    )
    for gap in result.scalars().all():
        meta = gap.metadata_json or {}
        if meta.get("source") != "comprehension_probe":
            continue
        concept = str(meta.get("concept") or gap.user_question or gap.gap_summary).strip()
        if not concept:
            continue
        key = concept.lower().strip()
        if key not in concept_map:
            concept_map[key] = {
                "concept": concept,
                "total_errors": 0,
                "mastered_errors": 0,
                "error_categories": {},
                "diagnoses": {},
                "latest_error_at": gap.created_at,
                "sample_questions": [],
                "misconception_types": [],
            }
        entry = concept_map[key]
        entry["total_errors"] += 1
        mt = meta.get("misconception_type")
        if mt:
            entry["misconception_types"].append(mt)
        if gap.created_at and (
            entry["latest_error_at"] is None or gap.created_at > entry["latest_error_at"]
        ):
            entry["latest_error_at"] = gap.created_at
        if len(entry["sample_questions"]) < 3:
            entry["sample_questions"].append({
                "question": gap.gap_summary[:200],
                "user_answer": "",
                "correct_answer": gap.answer_anchor[:100] if gap.answer_anchor else "",
                "error_category": meta.get("probe_type"),
                "diagnosis": mt,
            })


async def store_comprehension_gap(
    db: AsyncSession,
    *,
    user_id: uuid.UUID,
    course_id: uuid.UUID,
    topic: str,
    understood: bool,
    probe_type: str,
    misconception_type: str | None = None,
    notes: str = "",
    content_node_id: uuid.UUID | None = None,
) -> LearningGap | None:
    if understood:
        return None
    summary = f"理解缺口：{topic}"
    anchor = notes or f"需要掌握：{topic}"
    mode = "feynman" if probe_type == "feynman" else "dynamic_quiz"
    return await store_chat_gap(
        db,
        user_id=user_id,
        course_id=course_id,
        user_question=topic,
        gap_summary=summary,
        answer_anchor=anchor,
        review_mode=mode,
        gap_type="conceptual" if misconception_type else "application",
        confidence=0.8,
        content_node_id=content_node_id,
        metadata={
            "source": "comprehension_probe",
            "probe_type": probe_type,
            "misconception_type": misconception_type,
        },
    )
