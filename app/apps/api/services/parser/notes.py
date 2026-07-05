"""AI Notes restructuring service.

Takes content tree nodes and restructures them based on user preferences.
Supports formats: guided, bullet_point, table, mind_map, step_by_step, summary.

Phase 0-B: LLM-based restructuring with Mermaid/KaTeX output.
Markdown output rules: config/markdown/format.json (remark-gfm + remark-math stack).
"""

from __future__ import annotations

from services.ingestion.markdown_config import build_visual_prompt
from services.ingestion.markdown_math import prepare_markdown_for_render
from services.llm.router import get_llm_client
from services.localization.output_language import OutputLanguagePolicy, augment_system_prompt

DEFAULT_NOTE_FORMAT = "guided"
DEFAULT_EXPLANATION_STYLE = "conversational"

READABILITY_RULES = """Readability (all formats):
- Do NOT dump more than 4 consecutive bullet points of jargon without a plain-language sentence between lists
- When introducing a technical term for the first time, add a short "人话版：" or plain-language gloss on the same or next line
- Prefer short paragraphs (at most 3 lines) before lists or diagrams
- Help the reader feel they learned something: end with clear takeaways, not raw fact lists
- Use GitHub alert blockquotes for emphasis: > [!IMPORTANT], > [!TIP], > [!NOTE] (one idea per alert)
- Do NOT add information not present in the original content
- If the source is scraped English web/GitHub text, rewrite in Simplified Chinese while keeping code, URLs, and product names unchanged
- Remove navigation chrome (e.g. "Skip to content", sign-in prompts, file tree listings)"""

# Format-specific system prompts for note restructuring
FORMAT_PROMPTS = {
    "guided": """Restructure the content as a guided study note that is easy and engaging to read.
Use EXACTLY these section headings (## level), in order, adapting titles to the topic language:

## 一句话听懂
Start with > [!IMPORTANT] block containing the single most important takeaway (≤40 Chinese characters or one short English sentence).

## 用一个比喻理解
2–3 sentences using a everyday-life analogy. Conversational tone.

## 流程怎么走
Brief intro sentence, then ONE ```mermaid flowchart TD``` diagram if the source describes a process (keep node labels short).
Skip this section only if there is no process or workflow in the source.

## 分步搞懂
For each major idea use ### 第 N 步：... (or ### Step N: ... in English).
Under each step include **人话版：** one plain sentence, then optional detail.
Insert > [!TIP] for a common pitfall or memory hook at least once in this section.

## 自测一下
2–3 questions the reader can answer without looking back (no answers provided).

## 本章带走
2–4 bullet takeaways the reader should remember tomorrow.

Do NOT replace this structure with a flat "关键要点" bullet list.""",

    "bullet_point": """Restructure the following content into clear, hierarchical bullet points.
Use markdown formatting:
- Main points as top-level bullets
- Sub-points indented with proper hierarchy
- Bold key terms
- Keep it concise but comprehensive""",

    "table": """Restructure the following content into markdown tables where appropriate.
- Use tables for comparisons, definitions, properties, or any structured data
- Include a brief intro paragraph before each table
- Bold headers and key terms""",

    "mind_map": """Restructure the following content as a Mermaid.js mind map diagram.
Output valid Mermaid mindmap syntax that can be rendered.
Example format:
```mermaid
mindmap
  root((Topic))
    Branch 1
      Sub-point
      Sub-point
    Branch 2
      Sub-point
```
Also include a brief text summary after the diagram.""",

    "step_by_step": """Restructure the following content as numbered steps or a process flow.
- Number each step clearly
- Include prerequisites if any
- Use arrows (→) to show flow/dependencies
- For complex processes, include a Mermaid flowchart:
```mermaid
graph TD
    A[Step 1] --> B[Step 2]
```""",

    "summary": """Create a concise summary of the following content.
- Start with a one-sentence overview
- List 3-5 key takeaways
- Include any important formulas using KaTeX: $formula$
- End with connections to other concepts if applicable""",
}

DETAIL_LEVEL_PROMPTS = {
    "concise": "Keep output brief: key points only, minimal prose.",
    "balanced": "Balance brevity with enough context for understanding.",
    "detailed": "Be thorough: include nuance, examples, and edge cases from the source.",
}

EXPLANATION_STYLE_PROMPTS = {
    "formal": "Use formal, academic tone.",
    "conversational": "Use conversational tone with rhetorical questions where helpful.",
    "socratic": "Use Socratic questioning to probe understanding.",
    "example_heavy": "Include concrete examples for every major point.",
    "step_by_step": "Break explanations into numbered, sequential steps.",
}


def build_notes_system_prompt(
    note_format: str = DEFAULT_NOTE_FORMAT,
    visual_preference: str = "auto",
    *,
    preferences: dict | None = None,
    course_metadata: dict | None = None,
    output_policy: OutputLanguagePolicy | None = None,
    detail_level: str | None = None,
    explanation_style: str | None = None,
) -> str:
    """Build the system prompt for note restructuring (exported for tests)."""
    format_prompt = FORMAT_PROMPTS.get(note_format, FORMAT_PROMPTS[DEFAULT_NOTE_FORMAT])
    visual_prompt = build_visual_prompt(visual_preference)
    prefs = preferences or {}
    resolved_detail = detail_level or prefs.get("detail_level", "balanced")
    resolved_style = explanation_style or prefs.get("explanation_style", DEFAULT_EXPLANATION_STYLE)
    detail_prompt = DETAIL_LEVEL_PROMPTS.get(resolved_detail, DETAIL_LEVEL_PROMPTS["balanced"])
    style_prompt = EXPLANATION_STYLE_PROMPTS.get(
        resolved_style, EXPLANATION_STYLE_PROMPTS[DEFAULT_EXPLANATION_STYLE],
    )

    system_prompt = f"""You are OpenTutor, an AI study assistant that restructures learning materials.

{format_prompt}

{visual_prompt}

Detail level: {detail_prompt}
Explanation style: {style_prompt}

{READABILITY_RULES}

Important:
- Preserve all important information from the original
- Use proper markdown formatting
- Include Mermaid diagrams and KaTeX formulas where they add value
- Keep Mermaid labels simple and diagram-safe; move detailed examples into prose below the diagram"""

    return augment_system_prompt(
        system_prompt,
        preferences=preferences,
        course_metadata=course_metadata,
        policy=output_policy,
    )


async def restructure_notes(
    content: str,
    title: str,
    note_format: str = DEFAULT_NOTE_FORMAT,
    visual_preference: str = "auto",
    *,
    preferences: dict | None = None,
    course_metadata: dict | None = None,
    output_policy: OutputLanguagePolicy | None = None,
    detail_level: str | None = None,
    explanation_style: str | None = None,
) -> str:
    """Restructure content based on user preference format."""
    system_prompt = build_notes_system_prompt(
        note_format,
        visual_preference,
        preferences=preferences,
        course_metadata=course_metadata,
        output_policy=output_policy,
        detail_level=detail_level,
        explanation_style=explanation_style,
    )

    user_message = f"## {title}\n\n{content}"

    client = get_llm_client()
    result, _ = await client.chat(system_prompt, user_message)
    return prepare_markdown_for_render(result)


async def restructure_content_tree(
    nodes: list[dict],
    note_format: str = DEFAULT_NOTE_FORMAT,
    visual_preference: str = "auto",
) -> list[dict]:
    """Restructure all content tree nodes."""
    results = []
    for node in nodes:
        if node.get("content"):
            ai_content = await restructure_notes(
                node["content"],
                node["title"],
                note_format,
                visual_preference,
            )
            results.append({**node, "ai_content": ai_content})
        else:
            results.append(node)
    return results
