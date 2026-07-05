"""Critic agent: reject quiz questions not supported by evidence."""

from __future__ import annotations

import json
import logging
import re
from typing import Any

from services.llm.router import get_llm_client
from services.localization.output_language import OutputLanguagePolicy, augment_system_prompt
from services.quiz_pipeline.quality import PreparedQuestionBatch
from services.quiz_pipeline.types import EvidenceBundle

logger = logging.getLogger(__name__)

CRITIC_PROMPT = """你是一位严格的考试审题专家。给定「检索证据」与「候选题目 JSON 数组」，判断每道题是否都能从证据中推出。

规则：
1. 若题目考查的事实、概念、结论在证据中找不到依据，标记为 unsupported
2. 允许合理的理解与应用，但不允许编造证据中不存在的信息
3. 只输出 JSON 对象，格式：
{"supported_indices": [0, 1], "unsupported_indices": [2], "notes": "简短中文说明"}

索引从 0 开始，对应题目数组顺序。"""


def _parse_critic_response(raw: str, question_count: int) -> set[int]:
    text = raw.strip()
    fence = re.search(r"```(?:json)?\s*([\s\S]*?)```", text)
    if fence:
        text = fence.group(1).strip()
    try:
        payload = json.loads(text)
    except json.JSONDecodeError:
        logger.warning("Critic returned non-JSON; keeping all questions.")
        return set(range(question_count))

    supported = payload.get("supported_indices")
    if isinstance(supported, list):
        indices = {int(i) for i in supported if isinstance(i, (int, float))}
        return {i for i in indices if 0 <= i < question_count}

    unsupported = payload.get("unsupported_indices")
    if isinstance(unsupported, list):
        bad = {int(i) for i in unsupported if isinstance(i, (int, float))}
        return {i for i in range(question_count) if i not in bad}

    return set(range(question_count))


async def critic_review(
    prepared: PreparedQuestionBatch,
    evidence: EvidenceBundle,
    *,
    title: str,
    preferences: dict | None = None,
    course_metadata: dict | None = None,
    output_policy: OutputLanguagePolicy | None = None,
) -> PreparedQuestionBatch:
    if not prepared.questions:
        return prepared

    client = get_llm_client()
    questions_payload: list[dict[str, Any]] = []
    for question in prepared.questions:
        metadata = question.get("problem_metadata") or {}
        questions_payload.append(
            {
                "question_type": question.get("question_type"),
                "question": question.get("question"),
                "source_evidence": metadata.get("source_evidence") if isinstance(metadata, dict) else None,
            }
        )

    user_msg = (
        f"章节标题: {title}\n\n"
        f"检索证据:\n{evidence.combined_text[:6000]}\n\n"
        f"候选题目:\n{json.dumps(questions_payload, ensure_ascii=False)}"
    )

    try:
        raw, _ = await client.chat(
            augment_system_prompt(
                CRITIC_PROMPT,
                preferences=preferences,
                course_metadata=course_metadata,
                policy=output_policy,
            ),
            user_msg,
        )
    except (ConnectionError, TimeoutError, ValueError, RuntimeError) as exc:
        logger.warning("Critic review failed for %s: %s", title, exc)
        prepared.warnings.append(f"Critic review skipped for {title}: {exc}")
        return prepared

    supported = _parse_critic_response(raw, len(prepared.questions))
    kept: list[dict] = []
    for index, question in enumerate(prepared.questions):
        if index in supported:
            kept.append(question)
        else:
            prepared.discarded_count += 1
            prepared.warnings.append(
                f"Critic rejected question {index + 1} in {title} as unsupported by evidence."
            )

    prepared.questions = kept
    return prepared
