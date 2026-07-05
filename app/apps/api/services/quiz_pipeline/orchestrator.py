"""Quiz generation pipeline orchestrator."""

from __future__ import annotations

import asyncio
import logging
import uuid

from sqlalchemy.ext.asyncio import AsyncSession

from services.localization.output_language import OutputLanguagePolicy
from dataclasses import replace

from services.output_contract import build_generation_context
from services.learning_profile.generation_profile import build_preference_prompt_block
from services.practice.annotation import parse_question_array
from services.quiz_pipeline.critic import critic_review
from services.quiz_pipeline.generator import generate_questions_raw
from services.quiz_pipeline.grounder import ground_questions
from services.quiz_pipeline.persister import archive_chapter_problems, build_problems_from_questions
from services.quiz_pipeline.planner import (
    MAX_NODE_ERRORS,
    minimum_valid_questions,
    should_run_critic,
    should_run_grounder,
    target_question_count,
)
from services.quiz_pipeline.quality import prepare_question_batch
from services.quiz_pipeline.retriever import list_eligible_course_nodes, retrieve_evidence
from services.quiz_pipeline.types import (
    EvidenceBundle,
    QuizGenerationOutcome,
    QuizGenerationRequest,
    QuizNodeFailure,
)

logger = logging.getLogger(__name__)


def _build_low_quality_failure(
    *,
    title: str,
    content_node_id: uuid.UUID | None,
    validated_count: int,
    required_count: int,
    discarded_count: int,
    errors: list[str],
) -> QuizNodeFailure:
    reason = (
        f"Only {validated_count} validated question(s) survived quality checks; "
        f"required at least {required_count} to save this node."
    )
    return QuizNodeFailure(
        node_id=str(content_node_id) if content_node_id else None,
        title=title,
        reason=reason,
        discarded_count=discarded_count,
        errors=errors[:MAX_NODE_ERRORS],
    )


def _apply_generation_defaults(request: QuizGenerationRequest, generation) -> QuizGenerationRequest:
    """Map learning profile generation settings onto the quiz request."""
    if generation is None:
        return request
    updates: dict = {}
    if request.difficulty is None:
        if generation.quiz_request_difficulty:
            updates["difficulty"] = generation.quiz_request_difficulty
        elif generation.quiz_difficulty == "adaptive":
            updates["difficulty"] = "adaptive"
    if request.mode is None and generation.quiz_mode_hint:
        updates["mode"] = generation.quiz_mode_hint
    if not updates:
        return request
    return replace(request, **updates)


async def _run_single_pipeline(
    db: AsyncSession,
    user_id: uuid.UUID,
    request: QuizGenerationRequest,
    evidence: EvidenceBundle,
    *,
    preferences: dict | None = None,
    course_metadata: dict | None = None,
    output_policy: OutputLanguagePolicy | None = None,
    profile_block: str | None = None,
) -> QuizGenerationOutcome:
    outcome = QuizGenerationOutcome()
    outcome.warnings.extend(evidence.warnings)

    if not evidence.combined_text.strip():
        outcome.node_failures.append(
            QuizNodeFailure(
                node_id=str(evidence.content_node_id) if evidence.content_node_id else None,
                title=evidence.title,
                reason="No usable content found for quiz generation.",
            )
        )
        return outcome

    raw = await generate_questions_raw(
        evidence,
        request,
        preferences=preferences,
        course_metadata=course_metadata,
        output_policy=output_policy,
        profile_block=profile_block,
    )
    questions = parse_question_array(raw)
    if not questions:
        outcome.warnings.append(f"No parsable quiz questions were returned for {evidence.title}.")
        outcome.node_failures.append(
            QuizNodeFailure(
                node_id=str(evidence.content_node_id) if evidence.content_node_id else None,
                title=evidence.title,
                reason="LLM output did not contain a valid question array.",
            )
        )
        return outcome

    prepared = await prepare_question_batch(
        questions=questions,
        title=evidence.title,
        evidence=evidence,
        allow_repair=True,
        preferences=preferences,
        course_metadata=course_metadata,
        output_policy=output_policy,
    )

    if should_run_grounder(request):
        prepared = ground_questions(prepared, evidence, title=evidence.title)

    if should_run_critic(request):
        prepared = await critic_review(
            prepared,
            evidence,
            title=evidence.title,
            preferences=preferences,
            course_metadata=course_metadata,
            output_policy=output_policy,
        )

    validated_count = len(prepared.questions)
    minimum_valid = minimum_valid_questions(evidence.combined_text)
    if validated_count < minimum_valid:
        outcome.validated_count = validated_count
        outcome.repaired_count = prepared.repaired_count
        outcome.discarded_count = prepared.discarded_count + validated_count
        outcome.warnings.extend(
            [
                f"{evidence.title}: discarded low-confidence quiz batch after validation "
                f"({validated_count}/{minimum_valid} usable questions).",
                *prepared.warnings,
            ]
        )
        outcome.node_failures.append(
            _build_low_quality_failure(
                title=evidence.title,
                content_node_id=evidence.content_node_id or request.content_node_id,
                validated_count=validated_count,
                required_count=minimum_valid,
                discarded_count=prepared.discarded_count + validated_count,
                errors=prepared.errors,
            )
        )
        return outcome

    limit = target_question_count(request, evidence)
    selected = prepared.questions[:limit] if limit else prepared.questions

    if request.archive_existing and (evidence.content_node_id or request.content_node_id):
        node_id = evidence.content_node_id or request.content_node_id
        if node_id is not None:
            archived = await archive_chapter_problems(db, request.course_id, node_id)
            if archived:
                outcome.warnings.append(
                    f"Archived {archived} previous question(s) for chapter {evidence.title}."
                )

    problems = build_problems_from_questions(
        selected,
        course_id=request.course_id,
        evidence=evidence,
        request=request,
    )

    outcome.problems = problems
    outcome.validated_count = validated_count
    outcome.repaired_count = prepared.repaired_count
    outcome.discarded_count = prepared.discarded_count
    outcome.warnings.extend(prepared.warnings)
    return outcome


async def run_quiz_generation(
    db: AsyncSession,
    user_id: uuid.UUID,
    request: QuizGenerationRequest,
    *,
    preferences: dict | None = None,
    course_metadata: dict | None = None,
    output_policy: OutputLanguagePolicy | None = None,
    preloaded_content: str | None = None,
    preloaded_title: str | None = None,
    profile_block: str | None = None,
) -> QuizGenerationOutcome:
    """Run the full quiz generation pipeline for one scope."""
    if request.scope == "course" and not request.content_node_id and preloaded_content is None:
        return await _run_course_batch(
            db,
            user_id,
            request,
            preferences=preferences,
            course_metadata=course_metadata,
            output_policy=output_policy,
        )

    evidence = await retrieve_evidence(
        db,
        user_id,
        request,
        preloaded_content=preloaded_content,
        preloaded_title=preloaded_title,
    )
    return await _run_single_pipeline(
        db,
        user_id,
        request,
        evidence,
        preferences=preferences,
        course_metadata=course_metadata,
        output_policy=output_policy,
        profile_block=profile_block,
    )


async def _run_course_batch(
    db: AsyncSession,
    user_id: uuid.UUID,
    request: QuizGenerationRequest,
    *,
    preferences: dict | None = None,
    course_metadata: dict | None = None,
    output_policy: OutputLanguagePolicy | None = None,
) -> QuizGenerationOutcome:
    target_count = request.count or 10
    max_nodes = min(max(target_count // 2, 3), 15)
    nodes = await list_eligible_course_nodes(db, request.course_id, max_nodes=max_nodes)

    outcome = QuizGenerationOutcome()
    sem = asyncio.Semaphore(3)

    async def _extract_node(node_id: uuid.UUID, title: str) -> QuizGenerationOutcome:
        async with sem:
            node_request = QuizGenerationRequest(
                course_id=request.course_id,
                content_node_id=node_id,
                scope="chapter",
                mode=request.mode,
                difficulty=request.difficulty,
                source=request.source,
                archive_existing=False,
            )
            try:
                return await asyncio.wait_for(
                    run_quiz_generation(
                        db,
                        user_id,
                        node_request,
                        preferences=preferences,
                        course_metadata=course_metadata,
                        output_policy=output_policy,
                    ),
                    timeout=60,
                )
            except asyncio.TimeoutError:
                logger.warning("Quiz extraction timed out for node %s", title)
                return QuizGenerationOutcome(
                    warnings=[f"{title}: extraction timed out."],
                    node_failures=[
                        QuizNodeFailure(
                            node_id=str(node_id),
                            title=title,
                            reason="Quiz extraction timed out for this node.",
                        ),
                    ],
                )

    results = await asyncio.gather(
        *[_extract_node(node.id, node.title or "Section") for node in nodes],
        return_exceptions=True,
    )
    failures: list[Exception] = []
    for item in results:
        if isinstance(item, QuizGenerationOutcome):
            outcome.extend(item)
        elif isinstance(item, Exception):
            failures.append(item)

    if failures and not outcome.problems and not outcome.node_failures:
        raise failures[0]
    if failures:
        outcome.warnings.append(
            f"Skipped {len(failures)}/{len(results)} content node(s) due to extraction errors."
        )
    return outcome


async def run_quiz_generation_with_context(
    db: AsyncSession,
    user_id: uuid.UUID,
    request: QuizGenerationRequest,
    *,
    preloaded_content: str | None = None,
    preloaded_title: str | None = None,
) -> QuizGenerationOutcome:
    """Resolve generation context then run the pipeline."""
    gen_ctx = await build_generation_context(db, request.course_id, user_id=user_id)
    llm_kwargs = gen_ctx.as_llm_kwargs()
    generation = gen_ctx.generation
    effective_request = _apply_generation_defaults(request, generation)
    profile_block = build_preference_prompt_block(generation) if generation else None
    return await run_quiz_generation(
        db,
        user_id,
        effective_request,
        preferences=llm_kwargs.get("preferences"),
        course_metadata=llm_kwargs.get("course_metadata"),
        output_policy=llm_kwargs.get("output_policy"),
        preloaded_content=preloaded_content,
        preloaded_title=preloaded_title,
        profile_block=profile_block,
    )
