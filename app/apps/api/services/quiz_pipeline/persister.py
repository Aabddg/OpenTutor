"""Build practice problems and manage chapter-scoped quiz batches."""

from __future__ import annotations

import uuid

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from models.practice import PracticeProblem
from services.practice.annotation import build_practice_problem
from services.quiz_pipeline.types import EvidenceBundle, QuizGenerationOutcome, QuizGenerationRequest, QuizSource


async def archive_chapter_problems(
    db: AsyncSession,
    course_id: uuid.UUID,
    content_node_id: uuid.UUID,
) -> int:
    result = await db.execute(
        select(PracticeProblem).where(
            PracticeProblem.course_id == course_id,
            PracticeProblem.content_node_id == content_node_id,
            PracticeProblem.is_diagnostic == False,  # noqa: E712
            PracticeProblem.is_archived == False,  # noqa: E712
        )
    )
    problems = result.scalars().all()
    for problem in problems:
        problem.is_archived = True
    return len(problems)


def build_problems_from_questions(
    questions: list[dict],
    *,
    course_id: uuid.UUID,
    evidence: EvidenceBundle,
    request: QuizGenerationRequest,
    source: QuizSource | None = None,
    start_order: int = 0,
) -> list[PracticeProblem]:
    resolved_source: QuizSource = source or request.source
    node_id = evidence.content_node_id or request.content_node_id
    problems: list[PracticeProblem] = []
    for index, question in enumerate(questions):
        metadata = question.get("problem_metadata") or {}
        if isinstance(metadata, dict):
            if node_id and not metadata.get("source_node_id"):
                metadata = {**metadata, "source_node_id": str(node_id)}
            question = {**question, "problem_metadata": metadata}

        problem = build_practice_problem(
            course_id=course_id,
            content_node_id=node_id,
            title=evidence.title,
            question=question,
            order_index=start_order + index,
            source=resolved_source,
        )
        if resolved_source == "ai_generated":
            problem.source_owner = "ai"
            problem.locked = False
        problems.append(problem)
    return problems


async def archive_all_course_practice_problems(
    db: AsyncSession,
    course_id: uuid.UUID,
) -> int:
    result = await db.execute(
        select(PracticeProblem).where(
            PracticeProblem.course_id == course_id,
            PracticeProblem.is_diagnostic == False,  # noqa: E712
            PracticeProblem.is_archived == False,  # noqa: E712
        )
    )
    problems = result.scalars().all()
    for problem in problems:
        problem.is_archived = True
    return len(problems)


async def persist_quiz_outcome(
    db: AsyncSession,
    course_id: uuid.UUID,
    outcome: QuizGenerationOutcome,
) -> None:
    max_order_result = await db.execute(
        select(func.max(PracticeProblem.order_index)).where(
            PracticeProblem.course_id == course_id,
            PracticeProblem.is_diagnostic == False,  # noqa: E712
            PracticeProblem.is_archived == False,  # noqa: E712
        )
    )
    next_order = (max_order_result.scalar() or 0) + 1
    for index, problem in enumerate(outcome.problems, start=next_order):
        problem.order_index = index
        db.add(problem)
    await db.commit()
