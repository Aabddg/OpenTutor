from __future__ import annotations

"""Quiz extraction service — thin compatibility layer over quiz_pipeline."""

import uuid

from models.practice import PracticeProblem
from services.localization.output_language import OutputLanguagePolicy
from services.quiz_pipeline import (
    QuizExtractionOutcome,
    QuizGenerationRequest,
    QuizNodeFailure,
    normalize_problem_metadata,
    prepare_generated_questions,
    run_quiz_generation,
)

EXTRACTION_PROMPT = __import__(
    "services.quiz_pipeline.generator",
    fromlist=["EXTRACTION_PROMPT"],
).EXTRACTION_PROMPT

_normalize_problem_metadata = normalize_problem_metadata

QUESTION_TYPES = {
    "mc": "Multiple Choice — one correct answer from 4 options",
    "tf": "True/False — statement is true or false",
    "short_answer": "Short Answer — brief text response",
    "fill_blank": "Fill in the Blank — complete the sentence",
    "matching": "Matching — match items from two columns",
    "select_all": "Select All That Apply — multiple correct answers",
    "free_response": "Free Response — extended written answer",
    "coding": "Coding — write code to solve a problem (LLM-graded, no execution)",
}


async def extract_questions(
    content: str,
    title: str,
    course_id: uuid.UUID,
    content_node_id: uuid.UUID | None = None,
    mode: str | None = None,
    difficulty: str | None = None,
    *,
    output_policy: OutputLanguagePolicy | None = None,
    preferences: dict | None = None,
    course_metadata: dict | None = None,
    db=None,
    user_id: uuid.UUID | None = None,
) -> QuizExtractionOutcome:
    """Extract practice questions from content using the quiz pipeline."""
    scope = "chapter" if content_node_id else "topic"
    request = QuizGenerationRequest(
        course_id=course_id,
        content_node_id=content_node_id,
        scope=scope,
        mode=mode,
        difficulty=difficulty,
        source="extracted",
        archive_existing=False,
    )

    if db is not None and user_id is not None:
        return await run_quiz_generation(
            db,
            user_id,
            request,
            preferences=preferences,
            course_metadata=course_metadata,
            output_policy=output_policy,
            preloaded_content=content,
            preloaded_title=title,
        )

    from services.quiz_pipeline.generator import generate_questions_raw
    from services.quiz_pipeline.grounder import ground_questions
    from services.quiz_pipeline.orchestrator import _build_low_quality_failure
    from services.quiz_pipeline.persister import build_problems_from_questions
    from services.quiz_pipeline.planner import minimum_valid_questions
    from services.quiz_pipeline.quality import prepare_question_batch
    from services.quiz_pipeline.retriever import chunk_text
    from services.quiz_pipeline.types import EvidenceBundle
    from services.practice.annotation import parse_question_array

    evidence = EvidenceBundle(
        title=title,
        content_text=content,
        chunks=chunk_text(content, node_id=str(content_node_id) if content_node_id else None),
        content_node_id=content_node_id,
    )

    raw = await generate_questions_raw(
        evidence,
        request,
        preferences=preferences,
        course_metadata=course_metadata,
        output_policy=output_policy,
    )
    questions = parse_question_array(raw)
    if not questions:
        return QuizExtractionOutcome(
            warnings=[f"No parsable quiz questions were returned for {title}."],
            node_failures=[
                QuizNodeFailure(
                    node_id=str(content_node_id) if content_node_id else None,
                    title=title,
                    reason="LLM output did not contain a valid question array.",
                ),
            ],
        )

    prepared = await prepare_question_batch(
        questions=questions,
        title=title,
        evidence=evidence,
        allow_repair=True,
        preferences=preferences,
        course_metadata=course_metadata,
        output_policy=output_policy,
    )

    if scope == "chapter":
        prepared = ground_questions(prepared, evidence, title=title)

    validated_count = len(prepared.questions)
    minimum_valid = minimum_valid_questions(content)
    if validated_count < minimum_valid:
        return QuizExtractionOutcome(
            validated_count=validated_count,
            repaired_count=prepared.repaired_count,
            discarded_count=prepared.discarded_count + validated_count,
            warnings=[
                f"{title}: discarded low-confidence quiz batch after validation "
                f"({validated_count}/{minimum_valid} usable questions).",
                *prepared.warnings,
            ],
            node_failures=[
                _build_low_quality_failure(
                    title=title,
                    content_node_id=content_node_id,
                    validated_count=validated_count,
                    required_count=minimum_valid,
                    discarded_count=prepared.discarded_count + validated_count,
                    errors=prepared.errors,
                ),
            ],
        )

    problems = build_problems_from_questions(
        prepared.questions,
        course_id=course_id,
        evidence=evidence,
        request=request,
    )

    return QuizExtractionOutcome(
        problems=problems,
        validated_count=validated_count,
        repaired_count=prepared.repaired_count,
        discarded_count=prepared.discarded_count,
        warnings=prepared.warnings,
    )


async def extract_all_questions(
    nodes: list[dict],
    course_id: uuid.UUID,
) -> list[PracticeProblem]:
    """Extract questions from all content tree nodes that have content."""
    all_problems: list[PracticeProblem] = []
    for node in nodes:
        if node.get("content") and len(node["content"]) > 100:
            outcome = await extract_questions(
                node["content"],
                node["title"],
                course_id,
                content_node_id=node.get("id"),
            )
            all_problems.extend(outcome.problems)
    return all_problems
