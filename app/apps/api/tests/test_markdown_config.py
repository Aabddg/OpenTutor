from services.ingestion.markdown_config import (
    build_format_rules_snippet,
    build_visual_prompt,
    load_markdown_format_config,
)


def test_config_loads():
    cfg = load_markdown_format_config()
    assert cfg["version"] == 1
    assert "remark-math" in cfg["renderStack"]["remarkPlugins"]


def test_visual_prompt_includes_math_rules():
    prompt = build_visual_prompt("auto")
    assert "KaTeX" in prompt or "remark-math" in prompt
    assert "$...$" in prompt
    assert "Never wrap LaTeX" in prompt or "parentheses" in prompt


def test_diagram_heavy_preference():
    prompt = build_visual_prompt("diagram_heavy")
    assert "Mermaid" in prompt


def test_format_rules_snippet():
    snippet = build_format_rules_snippet()
    assert "markdown output rules" in snippet.lower()
    assert "GFM" in snippet or "table" in snippet.lower()
