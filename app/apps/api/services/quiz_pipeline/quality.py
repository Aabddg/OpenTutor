"""Validate, repair, dedupe, and balance generated quiz questions."""

from __future__ import annotations

import logging
import math
from typing import Any

from services.localization.output_language import OutputLanguagePolicy, augment_system_prompt
from services.llm.router import get_llm_client
from services.output_contract.quiz_spec import QUIZ_REPAIR_RULES
from services.practice.annotation import (
    build_question_dedupe_key,
    normalize_problem_annotation,
    parse_question_array,
    validate_question_payload,
)
from services.quiz_pipeline.types import EvidenceBundle

logger = logging.getLogger(__name__)

REPAIR_PROMPT = """你正在修复一道不符合规范的练习题 JSON，使其可以安全保存。

""" + QUIZ_REPAIR_RULES + """

共享 schema：
{
  "question_type": "mc|tf|fill_blank|short_answer|select_all|matching|free_response|coding",
  "question": "...",
  "options": {"A": "...", "B": "...", "C": "...", "D": "..."} | null,
  "correct_answer": "...",
  "explanation": "...",
  "difficulty_layer": 1 | 2 | 3,
  "problem_metadata": {
    "core_concept": "...",
    "bloom_level": "remember|understand|apply|analyze|evaluate|create",
    "potential_traps": [],
    "layer_justification": "...",
    "skill_focus": "...",
    "source_section": "...",
    "source_evidence": "材料原句摘录"
  }
}"""

QUESTION_TYPE_SHARE_CAP = 0.6
QUESTION_TYPE_MIN_CAP = 2
SIMILARITY_DUPLICATE_THRESHOLD = 0.85


class PreparedQuestionBatch:
    def __init__(self) -> None:
        self.questions: list[dict[str, Any]] = []
        self.repaired_count = 0
        self.discarded_count = 0
        self.warnings: list[str] = []
        self.errors: list[str] = []


def normalize_problem_metadata(
    question: dict,
    *,
    title: str,
) -> tuple[int | None, dict]:
    normalized = normalize_problem_annotation(question, title=title, source="extracted")
    return normalized["difficulty_layer"], normalized["problem_metadata"]


def _question_token_set(text: str) -> set[str]:
    return {
        token
        for token in build_question_dedupe_key(text).split()
        if len(token) >= 3
    }


def questions_are_too_similar(first: str, second: str) -> bool:
    first_tokens = _question_token_set(first)
    second_tokens = _question_token_set(second)
    if not first_tokens or not second_tokens:
        return False
    union = first_tokens | second_tokens
    if not union:
        return False
    overlap = len(first_tokens & second_tokens) / len(union)
    return overlap >= SIMILARITY_DUPLICATE_THRESHOLD


def enforce_type_balance(
    questions: list[dict[str, Any]],
    *,
    title: str,
) -> tuple[list[dict[str, Any]], int, list[str]]:
    if len(questions) < 3:
        return questions, 0, []

    max_per_type = max(QUESTION_TYPE_MIN_CAP, math.ceil(len(questions) * QUESTION_TYPE_SHARE_CAP))
    type_counts: dict[str, int] = {}
    kept: list[dict[str, Any]] = []
    warnings: list[str] = []
    discarded = 0

    for question in questions:
        question_type = str(question.get("question_type") or "mc")
        if type_counts.get(question_type, 0) >= max_per_type:
            discarded += 1
            warnings.append(
                f"Dropped extra {question_type} question in {title} to keep the quiz batch diverse."
            )
            continue
        type_counts[question_type] = type_counts.get(question_type, 0) + 1
        kept.append(question)

    return kept, discarded, warnings


async def repair_question(
    *,
    client: Any,
    question: dict[str, Any],
    title: str,
    content: str,
    errors: list[str],
    preferences: dict | None = None,
    course_metadata: dict | None = None,
    output_policy: OutputLanguagePolicy | None = None,
) -> dict[str, Any] | None:
    source_excerpt = content[:3000]
    user_msg = (
        f"章节标题: {title}\n\n"
        f"校验错误:\n- " + "\n- ".join(errors[:6]) + "\n\n"
        f"材料摘录:\n{source_excerpt}\n\n"
        f"待修复题目 JSON:\n{question}"
    )
    system_prompt = augment_system_prompt(
        REPAIR_PROMPT,
        preferences=preferences,
        course_metadata=course_metadata,
        policy=output_policy,
    )
    try:
        repaired_raw, _ = await client.chat(system_prompt, user_msg)
    except (ConnectionError, TimeoutError, ValueError, RuntimeError) as exc:
        logger.warning("Quiz repair call failed for %s: %s", title, exc)
        return None

    repaired_questions = parse_question_array(repaired_raw)
    if repaired_questions:
        return repaired_questions[0]
    return None


async def prepare_question_batch(
    *,
    questions: list[dict[str, Any]],
    title: str,
    evidence: EvidenceBundle,
    allow_repair: bool = True,
    preferences: dict | None = None,
    course_metadata: dict | None = None,
    output_policy: OutputLanguagePolicy | None = None,
) -> PreparedQuestionBatch:
    client = get_llm_client()
    content = evidence.combined_text
    prepared = PreparedQuestionBatch()
    seen_questions: set[str] = set()

    for question in questions:
        validation = validate_question_payload(question, title=title, source="extracted")
        normalized = validation.question
        errors = list(validation.errors)
        repaired = False

        if errors and allow_repair:
            repaired_question = await repair_question(
                client=client,
                question=question,
                title=title,
                content=content,
                errors=errors,
                preferences=preferences,
                course_metadata=course_metadata,
                output_policy=output_policy,
            )
            if repaired_question is not None:
                repaired_validation = validate_question_payload(
                    repaired_question,
                    title=title,
                    source="extracted",
                )
                normalized = repaired_validation.question
                errors = list(repaired_validation.errors)
                repaired = len(errors) == 0

        if errors or normalized is None:
            prepared.discarded_count += 1
            prepared.errors.append("; ".join(errors[:3]) if errors else "question: validation failed")
            continue

        dedupe_key = build_question_dedupe_key(normalized["question"])
        if dedupe_key in seen_questions:
            prepared.discarded_count += 1
            prepared.warnings.append(f"Dropped duplicate question in {title}.")
            continue
        if any(
            existing.get("question_type") == normalized["question_type"]
            and questions_are_too_similar(existing["question"], normalized["question"])
            for existing in prepared.questions
        ):
            prepared.discarded_count += 1
            prepared.warnings.append(f"Dropped near-duplicate question in {title}.")
            continue

        seen_questions.add(dedupe_key)
        prepared.questions.append(normalized)
        if repaired:
            prepared.repaired_count += 1

    prepared.questions, type_balance_discards, type_balance_warnings = enforce_type_balance(
        prepared.questions,
        title=title,
    )
    prepared.discarded_count += type_balance_discards
    prepared.warnings.extend(type_balance_warnings)
    return prepared


async def prepare_generated_questions(
    *,
    raw_content: str,
    title: str,
) -> PreparedQuestionBatch:
    """Validate a raw assistant quiz payload before saving a generated set."""
    questions = parse_question_array(raw_content)
    if not questions:
        empty = PreparedQuestionBatch()
        empty.errors = ["payload: no valid question array found"]
        return empty

    prepared = PreparedQuestionBatch()
    seen_questions: set[str] = set()
    for question in questions:
        validation = validate_question_payload(question, title=title, source="generated")
        normalized = validation.question
        if validation.errors or normalized is None:
            prepared.discarded_count += 1
            prepared.errors.append(
                "; ".join(validation.errors[:3]) if validation.errors else "question: validation failed"
            )
            continue

        dedupe_key = build_question_dedupe_key(normalized["question"])
        if dedupe_key in seen_questions:
            prepared.discarded_count += 1
            prepared.warnings.append(f"Dropped duplicate generated question in {title}.")
            continue
        if any(
            existing.get("question_type") == normalized["question_type"]
            and questions_are_too_similar(existing["question"], normalized["question"])
            for existing in prepared.questions
        ):
            prepared.discarded_count += 1
            prepared.warnings.append(f"Dropped near-duplicate generated question in {title}.")
            continue

        seen_questions.add(dedupe_key)
        prepared.questions.append(normalized)

    prepared.questions, type_balance_discards, type_balance_warnings = enforce_type_balance(
        prepared.questions,
        title=title,
    )
    prepared.discarded_count += type_balance_discards
    prepared.warnings.extend(type_balance_warnings)
    return prepared
