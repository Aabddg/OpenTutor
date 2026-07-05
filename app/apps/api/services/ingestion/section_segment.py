"""Detect and inject markdown headings for documents without valid # structure.

Inspired by PageIndex heading trees, LangChain MarkdownHeaderTextSplitter, and
Unstructured title heuristics — tuned for GitHub README / scraped web docs where
Crawl4AI or plain-text fallbacks lose heading markers or emit degenerate '#' lines.
"""

from __future__ import annotations

import re

HEADING_PATTERN = re.compile(r"^(#{1,6})\s+(.+)$")
DEGENERATE_HASH_LINE = re.compile(r"^#+\s*$")
CODE_FENCE = re.compile(r"^```")
BOX_LINE = re.compile(r"^[\|\+\-\=_\u2500-\u257f\u2550-\u256c\s]{4,}$")
URL_LINE = re.compile(r"^https?://", re.I)
TABLE_ROW = re.compile(r"^\|.+\|$")
NUMBERED_SECTION = re.compile(r"^\d+\.\s+[A-Z\u4e00-\u9fff]")
BOLD_TITLE = re.compile(r"^\*\*(.+?)\*\*\s*$")

# Strong signals for README / docs section titles (checked before generic heuristics).
_STRONG_TITLE_PATTERNS: tuple[re.Pattern[str], ...] = tuple(
    re.compile(p, re.I)
    for p in (
        r"^what'?s new\b",
        r"^features$",
        r"^installation$",
        r"^usage$",
        r"^license$",
        r"^contributing$",
        r"^architecture\b",
        r"^how .+ works$",
        r"^how it works$",
        r"^supported stacks$",
        r"^available styles\b",
        r"^design system\b",
        r"^getting started$",
        r"^quick start$",
        r"^overview$",
        r"^introduction$",
        r"^summary$",
        r"^prerequisites$",
        r"^examples?$",
        r"^api reference$",
        r"^configuration$",
        r"^troubleshooting$",
        r"^star history$",
        r"^目录$",
        r"^概述$",
        r"^安装$",
        r"^用法$",
        r"^功能$",
        r"^架构$",
    )
)


def strip_degenerate_heading_lines(markdown: str) -> str:
    """Remove lines that are only '#' characters (common GitHub scrape noise)."""
    kept: list[str] = []
    for line in markdown.splitlines():
        if DEGENERATE_HASH_LINE.match(line.strip()):
            continue
        kept.append(line)
    return "\n".join(kept)


def _matches_strong_title(stripped: str) -> bool:
    return any(p.search(stripped) for p in _STRONG_TITLE_PATTERNS)


def _is_noise_line(stripped: str) -> bool:
    if not stripped:
        return True
    if BOX_LINE.match(stripped):
        return True
    if URL_LINE.match(stripped):
        return True
    if TABLE_ROW.match(stripped):
        return True
    if stripped in {"|", "/", "-", "•"}:
        return True
    if len(stripped) <= 2:
        return True
    if stripped.lower() in {"public", "main", "master", "code", "name", "history", "readme.md", "license"}:
        return True
    return False


def _is_section_title_line(stripped: str, *, prev_blank: bool, next_line: str | None) -> bool:
    if _is_noise_line(stripped):
        return False
    if HEADING_PATTERN.match(stripped):
        return False
    if stripped.startswith("#"):
        return False
    if len(stripped) < 3 or len(stripped) > 100:
        return False
    if stripped.count(".") > 2:
        return False
    if stripped.endswith(".") and len(stripped) > 50:
        return False

    bold = BOLD_TITLE.match(stripped)
    if bold:
        stripped = bold.group(1).strip()

    if _matches_strong_title(stripped):
        return True

    if NUMBERED_SECTION.match(stripped):
        return True

    if not prev_blank:
        return False

    next_stripped = (next_line or "").strip()
    if not next_stripped or _is_noise_line(next_stripped):
        return False
    # Section titles are usually followed by a paragraph, not another title-sized line.
    if len(next_stripped) < 24 and not next_stripped.startswith(("-", "*", "1.")):
        return False

    if not re.match(r"^[A-Z0-9\"'\u4e00-\u9fff]", stripped):
        return False

    words = stripped.split()
    if len(words) > 12:
        return False

    # Title-like: mostly words, not a sentence fragment from nav chrome.
    if words[0].lower() in {"skip", "reload", "dismiss", "fork", "star", "view", "you"}:
        return False

    return True


def inject_section_headings(markdown: str) -> str:
    """Promote detected section title lines to markdown ## headings."""
    lines = markdown.splitlines()
    output: list[str] = []
    first_heading_set = False
    injected = 0

    for index, line in enumerate(lines):
        stripped = line.strip()
        prev_blank = index == 0 or not lines[index - 1].strip()
        next_line = lines[index + 1] if index + 1 < len(lines) else None

        if _is_section_title_line(stripped, prev_blank=prev_blank, next_line=next_line):
            bold = BOLD_TITLE.match(stripped)
            title = bold.group(1).strip() if bold else stripped
            if not first_heading_set and index < 80:
                output.append(f"# {title}")
                first_heading_set = True
            else:
                output.append(f"## {title}")
            injected += 1
            continue

        output.append(line)

    if injected < 2:
        return markdown
    return "\n".join(output)


def prepare_markdown_for_tree(markdown: str, *, source_file: str = "") -> str:
    """Normalize markdown so _markdown_to_tree can build a multi-chapter hierarchy."""
    from services.ingestion.content_normalize import normalize_ingestion_markdown
    from services.ingestion.markdown_math import prepare_markdown_for_render

    text = normalize_ingestion_markdown(markdown, source_file=source_file)
    text = prepare_markdown_for_render(text)
    text = strip_degenerate_heading_lines(text)
    return inject_section_headings(text)
