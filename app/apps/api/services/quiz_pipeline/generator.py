"""LLM question generation from retrieved evidence."""

from __future__ import annotations

from services.llm.router import get_llm_client
from services.localization.output_language import OutputLanguagePolicy, augment_system_prompt
from services.output_contract.quiz_spec import QUIZ_OUTPUT_TYPE_SPEC
from services.practice.annotation import parse_question_array
from services.quiz_pipeline.types import EvidenceBundle, QuizGenerationRequest

MODE_QUIZ_HINTS: dict[str, str] = {
    "exam_prep": "\n\n模式：备考 — 偏向 L2–L3 难度，侧重应用与分析题。",
    "maintenance": "\n\n模式：复习巩固 — 只考查已学过的核心概念，侧重记忆与理解。",
    "self_paced": "\n\n模式：自主节奏 — 包含开放性、跨章节综合题。",
    "course_following": "\n\n模式：跟课 — 严格依据所给材料，不超出内容范围。禁止编造材料中不存在的事实。",
}

DIFFICULTY_HINTS: dict[str, str] = {
    "easy": "\n\n难度：简单 — 以 L1–L2 为主，考查基础定义与概念。",
    "medium": "\n\n难度：中等 — L1–L3 均衡，侧重理解与应用。",
    "hard": "\n\n难度：困难 — 以 L2–L3 为主，含干扰项与迁移场景。",
    "adaptive": "\n\n难度：自适应 — 混合 L1–L3，基础题与提高题均衡分布。",
}

EXTRACTION_PROMPT = """你是一位专业的教育出题专家，根据学习材料生成练习题。

规则：
1. 题目必须严格基于下方「检索证据」，不要编造证据中不存在的事实
2. 生成 3–8 道题，题型多样：mc、tf、fill_blank、short_answer、coding（技术类内容）
3. 所有面向学习者的文本一律使用简体中文（代码/公式/原文引用除外）
4. 每道题必须包含 correct_answer 和 explanation（中文解析，至少一句完整说明）
5. 为每道题填写 problem_metadata，必须包含：
   - core_concept、bloom_level、skill_focus（均用中文）
   - source_evidence：从检索证据中**原文照搬**的句子或短语（≤200 字，保持证据原语言，禁止意译或翻译）
   - source_section：章节标题

""" + QUIZ_OUTPUT_TYPE_SPEC + """

输出格式：仅输出 JSON 数组，不要附加任何说明文字。
IMPORTANT: Output ONLY the JSON array, no other text."""


def build_user_message(
    evidence: EvidenceBundle,
    request: QuizGenerationRequest,
) -> str:
    parts: list[str] = []
    if evidence.chunks:
        parts.append("## 检索证据\n")
        for index, chunk in enumerate(evidence.chunks, start=1):
            label = chunk.source
            parts.append(f"### 证据片段 {index} ({label})\n{chunk.text}\n")
    else:
        parts.append(f"## 检索证据\n\n{evidence.content_text}\n")

    parts.append(f"## 章节标题\n\n{evidence.title}\n")

    if request.mode and request.mode in MODE_QUIZ_HINTS:
        parts.append(MODE_QUIZ_HINTS[request.mode])
    if request.difficulty and request.difficulty in DIFFICULTY_HINTS:
        parts.append(DIFFICULTY_HINTS[request.difficulty])

    return "\n".join(parts)


async def generate_questions_raw(
    evidence: EvidenceBundle,
    request: QuizGenerationRequest,
    *,
    preferences: dict | None = None,
    course_metadata: dict | None = None,
    output_policy: OutputLanguagePolicy | None = None,
    profile_block: str | None = None,
) -> str:
    client = get_llm_client()
    user_msg = build_user_message(evidence, request)
    system_base = EXTRACTION_PROMPT
    if profile_block:
        system_base = system_base + "\n\n" + profile_block
    response, _ = await client.chat(
        augment_system_prompt(
            system_base,
            preferences=preferences,
            course_metadata=course_metadata,
            policy=output_policy,
        ),
        user_msg,
    )
    return response


async def generate_questions_parsed(
    evidence: EvidenceBundle,
    request: QuizGenerationRequest,
    *,
    preferences: dict | None = None,
    course_metadata: dict | None = None,
    output_policy: OutputLanguagePolicy | None = None,
) -> list[dict]:
    raw = await generate_questions_raw(
        evidence,
        request,
        preferences=preferences,
        course_metadata=course_metadata,
        output_policy=output_policy,
    )
    return parse_question_array(raw)
