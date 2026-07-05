"""Normalize scraped/imported content and titles for Chinese-first output."""

from __future__ import annotations

import re

# Lines to drop from scraped web pages (GitHub, generic nav chrome).
_BOILERPLATE_LINE_PATTERNS: tuple[re.Pattern[str], ...] = tuple(
    re.compile(p, re.IGNORECASE)
    for p in (
        r"^\s*skip to content\s*$",
        r"you signed in with another tab or window",
        r"you signed out in another tab or window",
        r"you switched accounts on another tab or window",
        r"reload to refresh your session",
        r"^\s*reload\s*$",
        r"^\s*dismiss alert\s*$",
        r"^\s*notifications\s*$",
        r"^\s*fork\s*$",
        r"^\s*star\s*$",
        r"^\s*public\s*$",
        r"^\s*go to file\s*$",
        r"^\s*open more actions menu\s*$",
        r"^\s*folders and files\s*$",
        r"^\s*latest commit\s*$",
        r"^\s*history\s*$",
        r"^\s*readme\s*$",
        r"^\s*license\s*$",
        r"^\s*code\s*$",
        r"^\s*issues\s*$",
        r"^\s*pull requests\s*$",
        r"^\s*actions\s*$",
        r"^\s*projects\s*$",
        r"^\s*security\s*$",
        r"^\s*insights\s*$",
        r"^\s*watch\s*$",
        r"^\s*contribute\s*$",
        r"^\s*main\s*$",
        r"^\s*master\s*$",
        r"^\s*\.github\s*$",
        r"^\s*\.gitignore\s*$",
        r"^\s*\.claude-plugin\s*$",
        r"^\s*\.cursor\s*$",
        r"^\s*\.shared\s*$",
        r"^\s*\.gitattributes\s*$",
        r"^\s*\.github/\s*$",
        r"^\s*\.claude-plugin/\s*$",
        r"^\s*\.cursor/\s*$",
        r"^\s*\.shared/\s*$",
        r"^\s*cli_assets/\s*$",
        r"^\s*screenshots/\s*$",
        r"^\s*skills/\s*$",
        r"^\s*src/\s*$",
        r"^\s*\.env\.example\s*$",
        r"^\s*CLAUDE\.md\s*$",
        r"^\s*README\.md\s*$",
        r"^\s*LICENSE\s*$",
        r"^\s*SKILL\.md\s*$",
        r"^\s*\.gitignore\s*$",
        r"^\s*fork\s+\d+\s*$",
        r"^\s*star\s+\d+\s*$",
        r"^\s*\d+\s+stars?\s*$",
        r"^\s*\d+\s+forks?\s*$",
    )
)

# Inline phrases stripped from otherwise useful lines.
_INLINE_JUNK_PHRASES: tuple[str, ...] = (
    "Skip to content",
    "You signed in with another tab or window.",
    "You signed out in another tab or window.",
    "You switched accounts on another tab or window.",
    "Reload to refresh your session.",
    "Reload to refresh your session",
    "Dismiss alert",
)

# Whole-line patterns for repo file-tree dumps (path-only lines).
_FILE_TREE_LINE = re.compile(
    r"^[\s\-+|]*(?:\.?[a-z0-9@._\-/\\]+/?)+\s*$",
    re.IGNORECASE,
)

_POOR_TITLE_PATTERNS: tuple[re.Pattern[str], ...] = tuple(
    re.compile(p, re.IGNORECASE)
    for p in (
        r"skip to content",
        r"you signed in",
        r"you signed out",
        r"you switched accounts",
        r"reload to refresh",
        r"^https?://",
        r"github\.com/",
        r"^untitled$",
        r"^unnamed",
        r"\.pdf$",
        r"^[a-f0-9]{8,}",
    )
)

_HEADING_PATTERN = re.compile(r"^#{1,6}\s+(.+)$")
_GITHUB_REPO_PATTERN = re.compile(r"github\.com/[^/\s]+/([^/\s#?]+)", re.IGNORECASE)
_GITHUB_TITLE_REPO_PATTERN = re.compile(
    r"github[^/]*[/\-\s]+([A-Za-z0-9_.-]+)/([^/\s:#?]+)",
    re.IGNORECASE,
)
_CJK_PATTERN = re.compile(r"[\u4e00-\u9fff]")
_ASCII_WORD_PATTERN = re.compile(r"[a-zA-Z]{3,}")
_GITHUB_SCRAPE_MARKERS = (
    "skip to content",
    "you signed in with another tab",
    "reload to refresh your session",
    "folders and files",
    "latest commit",
)


def is_poor_title(title: str) -> bool:
    """True when a node title looks like scraped noise rather than a real section name."""
    t = (title or "").strip()
    if not t:
        return True
    if len(t) > 100:
        return True
    for pattern in _POOR_TITLE_PATTERNS:
        if pattern.search(t):
            return True
    # Sentence-fragment nav text
    if t.lower().startswith(("skip to", "you signed", "reload", "dismiss")):
        return True
    return False


def _strip_inline_junk(line: str) -> str:
    cleaned = line
    for phrase in _INLINE_JUNK_PHRASES:
        cleaned = re.sub(re.escape(phrase), "", cleaned, flags=re.IGNORECASE)
    return cleaned.strip()


def _is_file_tree_noise(line: str) -> bool:
    stripped = line.strip()
    if not stripped or len(stripped) > 120:
        return False
    # Skip decorative separators before regex (avoids catastrophic backtracking).
    if not re.search(r"[a-z0-9]", stripped, re.IGNORECASE):
        return False
    if _FILE_TREE_LINE.match(stripped):
        # Keep lines that look like prose, not repo paths
        if " " in stripped and not stripped.startswith((".", "/")):
            return False
        if stripped.count("/") >= 1 or stripped.endswith("/"):
            return True
        if re.match(r"^[\.\w\-]+\.(md|txt|json|yml|yaml|toml|gitignore)$", stripped, re.I):
            return True
    return False


def _find_content_start(lines: list[str]) -> int:
    """Skip scraped preamble until the first meaningful heading or paragraph."""
    for index, line in enumerate(lines):
        stripped = _strip_inline_junk(line)
        if not stripped:
            continue
        if any(p.search(stripped) for p in _BOILERPLATE_LINE_PATTERNS):
            continue
        if _is_file_tree_noise(stripped):
            continue
        heading = _HEADING_PATTERN.match(stripped)
        if heading and not is_poor_title(heading.group(1)):
            return index
        if len(stripped) >= 24 and not is_poor_title(stripped):
            lowered = stripped.lower()
            if not any(marker in lowered for marker in _GITHUB_SCRAPE_MARKERS):
                return index
    return 0


def is_mostly_english(text: str, *, threshold: float = 0.55) -> bool:
    """Heuristic: True when content is predominantly English prose."""
    if not text or len(text.strip()) < 40:
        return False
    cjk_count = len(_CJK_PATTERN.findall(text))
    ascii_words = len(_ASCII_WORD_PATTERN.findall(text))
    if cjk_count >= 24:
        return False
    total = cjk_count + ascii_words
    if total == 0:
        return False
    return (ascii_words / total) >= threshold


def has_scrape_boilerplate(text: str) -> bool:
    lowered = (text or "").lower()
    return any(marker in lowered for marker in _GITHUB_SCRAPE_MARKERS)


def needs_content_localization(text: str) -> bool:
    """True when raw content should be cleaned and/or translated to Chinese."""
    if not text:
        return False
    return has_scrape_boilerplate(text) or is_mostly_english(text)


def normalize_ingestion_markdown(markdown: str, *, source_file: str = "") -> str:
    """Remove common web UI boilerplate before building the content tree."""
    if not markdown:
        return markdown

    kept: list[str] = []
    for line in markdown.splitlines():
        stripped = _strip_inline_junk(line)
        if not stripped:
            kept.append("")
            continue
        if any(p.search(stripped) for p in _BOILERPLATE_LINE_PATTERNS):
            continue
        if _is_file_tree_noise(stripped):
            continue
        kept.append(stripped)

    start = _find_content_start(kept)
    trimmed = kept[start:] if start else kept
    text = "\n".join(trimmed)
    text = re.sub(r"\n{3,}", "\n\n", text).strip()
    return text


def prepare_content_for_display(markdown: str, *, source_file: str = "") -> str:
    """Clean scraped markdown for API/display without LLM translation."""
    from services.ingestion.markdown_math import prepare_markdown_for_render

    text = normalize_ingestion_markdown(markdown, source_file=source_file)
    return prepare_markdown_for_render(text)


def _first_meaningful_heading(markdown: str) -> str | None:
    for line in markdown.splitlines():
        match = _HEADING_PATTERN.match(line.strip())
        if not match:
            continue
        title = match.group(1).strip()
        if title and not is_poor_title(title):
            return title[:120]
    return None


def _github_repo_name(source_file: str) -> str | None:
    match = _GITHUB_REPO_PATTERN.search(source_file or "")
    if match:
        return match.group(1).strip()
    title_match = _GITHUB_TITLE_REPO_PATTERN.search(source_file or "")
    if title_match:
        return f"{title_match.group(1)}/{title_match.group(2).strip()}"
    return None


def infer_root_title(source_file: str, markdown: str) -> str:
    """Heuristic Chinese-friendly title when LLM renaming is unavailable."""
    heading = _first_meaningful_heading(markdown)
    if heading:
        return heading

    repo = _github_repo_name(source_file)
    if repo:
        readable = repo.replace("-", " ").replace("_", " ").strip()
        return f"{readable} 资料"

    label = (source_file or "").strip()
    if label and not is_poor_title(label):
        if len(label) > 80:
            return label[:77] + "…"
        return label

    return "导入章节"


def infer_fallback_section_title(source_file: str, content_preview: str) -> str:
    """Fallback section title from content when AI title generation fails."""
    heading = _first_meaningful_heading(content_preview)
    if heading:
        return heading

    repo = _github_repo_name(source_file)
    if repo:
        readable = repo.replace("-", " ").replace("_", " ").strip()
        return f"{readable} 正文"

    for line in content_preview.splitlines():
        line = line.strip()
        if len(line) >= 8 and not is_poor_title(line):
            return line[:80]

    return "章节内容"
