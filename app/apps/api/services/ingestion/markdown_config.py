"""Load shared markdown format config (config/markdown/format.json)."""

from __future__ import annotations

import json
import re
from functools import lru_cache
from pathlib import Path
from typing import Any

_APP_ROOT = Path(__file__).resolve().parents[4]
_FORMAT_JSON = _APP_ROOT / "config" / "markdown" / "format.json"


@lru_cache(maxsize=1)
def load_markdown_format_config() -> dict[str, Any]:
    with _FORMAT_JSON.open(encoding="utf-8") as fh:
        return json.load(fh)


def get_normalization_config() -> dict[str, Any]:
    return load_markdown_format_config()["normalization"]


def get_katex_config() -> dict[str, Any]:
    return load_markdown_format_config()["katex"]


def get_mermaid_config() -> dict[str, Any]:
    return load_markdown_format_config()["mermaid"]


def latex_command_pattern() -> re.Pattern[str]:
    norm = get_normalization_config()
    commands = "|".join(re.escape(cmd) for cmd in norm["latexCommands"])
    return re.compile(rf"\\(?:{commands})\b")


def build_visual_prompt(visual_preference: str = "auto") -> str:
    """Build AI visual/math/table rules from shared config."""
    rules = load_markdown_format_config()["aiOutputRules"]
    sections: list[str] = [
        "You are an expert at choosing the best visual representation for educational content.",
    ]

    pref = rules["visualPreferenceOverrides"].get(
        visual_preference,
        rules["visualPreferenceOverrides"]["auto"],
    )
    sections.append(f"Visual preference ({visual_preference}): {pref}")

    sections.append("Math (KaTeX / remark-math):")
    sections.extend(f"- {line}" for line in rules["math"])

    sections.append("Tables (remark-gfm):")
    sections.extend(f"- {line}" for line in rules["tables"])

    sections.append("Diagrams (Mermaid):")
    sections.extend(f"- {line}" for line in rules["mermaid"])

    sections.append("General markdown:")
    sections.extend(f"- {line}" for line in rules["general"])

    return "\n".join(sections)


def build_format_rules_snippet() -> str:
    """Short rules block appended to any LLM markdown generation prompt."""
    rules = load_markdown_format_config()["aiOutputRules"]
    lines = ["Follow these markdown output rules:"]
    for group in ("math", "tables", "mermaid", "general"):
        for item in rules[group]:
            lines.append(f"- {item}")
    return "\n".join(lines)
