"""Ground quiz questions against retrieved evidence."""

from __future__ import annotations

import re

from services.quiz_pipeline.quality import PreparedQuestionBatch
from services.quiz_pipeline.types import EvidenceBundle

_GROUNDING_STOPWORDS = {
    "a", "an", "and", "are", "be", "can", "do", "for", "from", "help", "how", "i",
    "in", "is", "it", "me", "my", "of", "on", "or", "please", "the", "this", "to",
    "what", "why", "with", "you", "的", "是", "在", "了", "和", "与", "或", "为",
    "以", "及", "等", "中", "对", "将", "被", "从", "到", "一个", "一种",
}

MIN_EVIDENCE_COVERAGE = 0.08
MIN_EVIDENCE_CHARS = 8
MIN_ENGLISH_TERM_OVERLAP = 3


def _normalize_tokens(text: str) -> set[str]:
    lowered = text.lower()
    tokens = re.findall(r"[\w\u4e00-\u9fff]+", lowered)
    return {token for token in tokens if len(token) >= 2 and token not in _GROUNDING_STOPWORDS}


def evidence_coverage(evidence_text: str, source_evidence: str) -> float:
    evidence_terms = _normalize_tokens(evidence_text)
    source_terms = _normalize_tokens(source_evidence)
    if not evidence_terms or not source_terms:
        return 0.0
    overlap = evidence_terms & source_terms
    return len(overlap) / max(len(evidence_terms), 1)


def _english_terms(text: str) -> set[str]:
    return {
        term.lower()
        for term in re.findall(r"[a-zA-Z][\w-]{2,}", text)
    }


def _question_context_text(question: dict) -> str:
    metadata = question.get("problem_metadata") or {}
    if not isinstance(metadata, dict):
        metadata = {}
    options = question.get("options") or {}
    option_text = " ".join(str(value) for value in options.values()) if isinstance(options, dict) else ""
    return " ".join(
        part
        for part in (
            str(question.get("question") or ""),
            str(question.get("explanation") or ""),
            option_text,
            str(metadata.get("core_concept") or ""),
            str(metadata.get("source_evidence") or ""),
        )
        if part
    )


def _best_evidence_coverage(source_evidence: str, texts: list[str]) -> float:
    if not source_evidence.strip() or not texts:
        return 0.0
    return max(
        max(
            evidence_coverage(text, source_evidence),
            evidence_coverage(source_evidence, text),
        )
        for text in texts
        if text.strip()
    )


def _english_term_overlap(source_evidence: str, texts: list[str]) -> int:
    source_terms = _english_terms(source_evidence)
    if not source_terms:
        return 0
    combined_terms = set().union(*(_english_terms(text) for text in texts))
    return len(source_terms & combined_terms)


def _source_evidence_in_text(source_evidence: str, combined: str) -> bool:
    cleaned = source_evidence.strip()
    if len(cleaned) < MIN_EVIDENCE_CHARS:
        return False
    if cleaned in combined:
        return True
    return (
        evidence_coverage(combined, cleaned) >= MIN_EVIDENCE_COVERAGE
        or evidence_coverage(cleaned, combined) >= MIN_EVIDENCE_COVERAGE
    )


def _question_supported_by_texts(question: dict, texts: list[str]) -> bool:
    context = _question_context_text(question)
    if not context.strip() or not texts:
        return False
    if _best_evidence_coverage(context, texts) >= MIN_EVIDENCE_COVERAGE:
        return True
    return _english_term_overlap(context, texts) >= MIN_ENGLISH_TERM_OVERLAP


def _is_supported_by_evidence(
    *,
    source_evidence: str,
    question: dict,
    texts: list[str],
) -> bool:
    if source_evidence and _best_evidence_coverage(source_evidence, texts) >= MIN_EVIDENCE_COVERAGE:
        return True
    if source_evidence and _english_term_overlap(source_evidence, texts) >= MIN_ENGLISH_TERM_OVERLAP:
        return True
    return _question_supported_by_texts(question, texts)


def ground_questions(
    prepared: PreparedQuestionBatch,
    evidence: EvidenceBundle,
    *,
    title: str,
) -> PreparedQuestionBatch:
    texts = [chunk.text for chunk in evidence.chunks if chunk.text.strip()]
    if not texts:
        texts = [evidence.combined_text]
    combined = evidence.combined_text
    if not combined.strip():
        return prepared

    original_questions = list(prepared.questions)
    grounded: list[dict] = []
    for question in prepared.questions:
        metadata = question.get("problem_metadata") or {}
        if not isinstance(metadata, dict):
            metadata = {}

        source_evidence = str(metadata.get("source_evidence") or "").strip()
        if not source_evidence:
            source_evidence = str(question.get("question") or "")[:120]

        if _is_supported_by_evidence(
            source_evidence=source_evidence,
            question=question,
            texts=texts,
        ):
            if not metadata.get("source_evidence"):
                metadata = {**metadata, "source_evidence": source_evidence[:200]}
            if evidence.content_node_id and not metadata.get("source_node_id"):
                metadata = {**metadata, "source_node_id": str(evidence.content_node_id)}
            question = {**question, "problem_metadata": metadata}
            grounded.append(question)
            continue

        prepared.discarded_count += 1
        prepared.warnings.append(
            f"Dropped ungrounded question in {title}: missing evidence support."
        )

    if not grounded and original_questions:
        prepared.warnings.append(
            f"Grounder kept validated questions for {title} after strict overlap found none; "
            "critic review will apply."
        )
        prepared.questions = original_questions
        return prepared

    prepared.questions = grounded
    return prepared
