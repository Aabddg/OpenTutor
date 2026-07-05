"""Tests for the quiz generation pipeline."""

from __future__ import annotations

import json
import uuid
from unittest.mock import AsyncMock, patch

import pytest

from services.quiz_pipeline.grounder import evidence_coverage, ground_questions
from services.quiz_pipeline.quality import PreparedQuestionBatch, prepare_generated_questions
from services.quiz_pipeline.types import EvidenceBundle, QuizGenerationRequest


def _sample_question(*, evidence: str = " mitochondria is the powerhouse of the cell") -> dict:
    return {
        "question_type": "mc",
        "question": "细胞中被称为「动力工厂」的结构是什么？",
        "options": {"A": "细胞核", "B": "线粒体", "C": "核糖体", "D": "高尔基体"},
        "correct_answer": "B",
        "explanation": "线粒体负责产生 ATP，因此被称为动力工厂。",
        "difficulty_layer": 1,
        "problem_metadata": {
            "core_concept": "细胞器功能",
            "bloom_level": "remember",
            "skill_focus": "概念记忆",
            "layer_justification": "直接考查定义",
            "source_section": "细胞结构",
            "source_evidence": evidence,
            "potential_traps": [],
        },
    }


def test_evidence_coverage_detects_overlap():
    combined = "The mitochondria is the powerhouse of the cell."
    assert evidence_coverage(combined, "mitochondria powerhouse cell") > 0.1


def test_ground_questions_keeps_supported_items():
    evidence = EvidenceBundle(
        title="Cells",
        content_text="The mitochondria is the powerhouse of the cell.",
        chunks=[],
    )
    prepared = PreparedQuestionBatch()
    prepared.questions = [_sample_question()]
    grounded = ground_questions(prepared, evidence, title="Cells")
    assert len(grounded.questions) == 1


def test_ground_questions_drops_unsupported_items():
    evidence = EvidenceBundle(
        title="Cells",
        content_text="The mitochondria is the powerhouse of the cell.",
        chunks=[],
    )
    prepared = PreparedQuestionBatch()
    prepared.questions = [
        _sample_question(evidence="quantum entanglement in black holes"),
    ]
    grounded = ground_questions(prepared, evidence, title="Cells")
    assert len(grounded.questions) == 0
    assert grounded.discarded_count == 1


def test_validate_question_payload_preserves_source_evidence():
    from services.practice.annotation import validate_question_payload

    validation = validate_question_payload(_sample_question(), title="Cells", source="extracted")
    assert validation.is_valid is True
    assert validation.question is not None
    assert "source_evidence" in validation.question["problem_metadata"]
    assert "mitochondria" in validation.question["problem_metadata"]["source_evidence"]


def test_validate_question_payload_accepts_type_alias():
    from services.practice.annotation import validate_question_payload

    payload = {
        **{k: v for k, v in _sample_question().items() if k != "question_type"},
        "type": "mc",
    }
    validation = validate_question_payload(payload, title="Cells", source="extracted")
    assert validation.is_valid is True
    assert validation.question is not None
    assert validation.question["question_type"] == "mc"


@pytest.mark.asyncio
async def test_prepare_generated_questions_still_validates_payload():
    prepared = await prepare_generated_questions(
        raw_content=json.dumps([_sample_question()]),
        title="Cells",
    )
    assert len(prepared.questions) == 1


@pytest.mark.asyncio
async def test_run_single_pipeline_with_mock_llm():
    from services.quiz_pipeline.orchestrator import run_quiz_generation

    course_id = uuid.uuid4()
    node_id = uuid.uuid4()
    user_id = uuid.uuid4()
    llm_payload = json.dumps([_sample_question()])

    evidence = EvidenceBundle(
        title="Cells",
        content_text="The mitochondria is the powerhouse of the cell.",
        content_node_id=node_id,
        chunks=[],
    )

    mock_db = AsyncMock()
    mock_db.execute = AsyncMock(return_value=AsyncMock(scalars=AsyncMock(return_value=AsyncMock(all=AsyncMock(return_value=[])))))

    with patch(
        "services.quiz_pipeline.orchestrator.retrieve_evidence",
        new=AsyncMock(return_value=evidence),
    ), patch(
        "services.quiz_pipeline.orchestrator.generate_questions_raw",
        new=AsyncMock(return_value=llm_payload),
    ), patch(
        "services.quiz_pipeline.orchestrator.critic_review",
        new=AsyncMock(side_effect=lambda prepared, *args, **kwargs: prepared),
    ), patch(
        "services.quiz_pipeline.orchestrator.archive_chapter_problems",
        new=AsyncMock(return_value=0),
    ):
        request = QuizGenerationRequest(
            course_id=course_id,
            content_node_id=node_id,
            scope="chapter",
            archive_existing=True,
        )
        outcome = await run_quiz_generation(mock_db, user_id, request)

    assert outcome.validated_count >= 1
    assert len(outcome.problems) >= 1
    assert outcome.problems[0].content_node_id == node_id
