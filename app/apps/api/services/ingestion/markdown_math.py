"""Normalize AI-generated markdown for KaTeX/GFM rendering (config-driven)."""

from __future__ import annotations

import re

from services.ingestion.markdown_config import get_normalization_config, latex_command_pattern

_LIST_LINE_RE = re.compile(r"^\s*(?:[-*+]|\d+\.)\s+")


def _is_list_line(line: str) -> bool:
    return bool(_LIST_LINE_RE.match(line))


def _contains_latex(text: str) -> bool:
    return bool(latex_command_pattern().search(text))


def _escape_percent_in_math(latex: str) -> str:
    norm = get_normalization_config()
    if not norm.get("escapePercentInMath", True):
        return latex
    return re.sub(r"(?<!\\)%", r"\\%", latex)


def _is_display_math(inner: str) -> bool:
    triggers = get_normalization_config()["displayMathTriggers"]
    if any(f"\\{cmd}" in inner for cmd in triggers["commands"]):
        return True
    return len(inner) >= int(triggers["minInnerLength"])


def _escape_backslashes_in_math_body(body: str) -> str:
    return re.sub(r"\\(?=[a-zA-Z%{}|[\]])", r"\\\\", body)


def escape_backslashes_in_math_delimiters(markdown: str) -> str:
    """Double backslashes in $...$ / $$...$$ on list lines for CommonMark escaping."""

    def escape_line(line: str) -> str:
        if not _is_list_line(line):
            return line

        def repl_display(match: re.Match[str]) -> str:
            return f"$${_escape_backslashes_in_math_body(match.group(1).strip())}$$"

        def repl_inline(match: re.Match[str]) -> str:
            return f"${_escape_backslashes_in_math_body(match.group(1).strip())}$"

        text = re.sub(r"\$\$([\s\S]+?)\$\$", repl_display, line)
        return re.sub(r"\$([^$\n]+?)\$", repl_inline, text)

    return "\n".join(escape_line(line) for line in markdown.split("\n"))


def _wrap_paren_latex(line: str) -> str:
    if not _contains_latex(line):
        return line
    if re.match(r"^\s*\${1,2}.+\${1,2}\s*$", line):
        return line

    prefixes = get_normalization_config()["parenLatexOpenPrefixes"]
    inline_only = _is_list_line(line)
    result: list[str] = []
    cursor = 0

    while cursor < len(line):
        candidates = [line.find(prefix, cursor) for prefix in prefixes]
        candidates = [idx for idx in candidates if idx != -1]
        if not candidates:
            result.append(line[cursor:])
            break

        next_open = min(candidates)
        result.append(line[cursor:next_open])

        depth = 0
        close_idx = -1
        for i in range(next_open, len(line)):
            ch = line[i]
            if ch == "(":
                depth += 1
            elif ch == ")":
                depth -= 1
                if depth == 0:
                    close_idx = i
                    break

        if close_idx == -1:
            result.append(line[next_open:])
            break

        inner = _escape_percent_in_math(line[next_open + 1 : close_idx].strip())
        if _contains_latex(inner):
            if not inline_only and _is_display_math(inner):
                result.append(f"\n\n$${inner}$$\n\n")
            else:
                result.append(f"${inner}$")
        else:
            result.append(line[next_open : close_idx + 1])

        cursor = close_idx + 1

    return "".join(result)


def normalize_markdown_math(markdown: str) -> str:
    """Convert ``( \\text{...} )`` wrappers to ``$...$`` / ``$$...$$``."""
    if not markdown:
        return markdown
    return "\n".join(_wrap_paren_latex(line) for line in markdown.split("\n"))


def normalize_markdown_tables(markdown: str) -> str:
    """Split jammed GFM table rows onto separate lines."""
    norm = get_normalization_config()
    if not norm.get("splitJammedTableRows", True):
        return markdown

    jam_pattern = re.compile(norm["tableRowJamPattern"])
    output: list[str] = []
    for line in markdown.split("\n"):
        trimmed = line.strip()
        if trimmed.startswith("|") and "|" in trimmed[1:] and jam_pattern.search(line):
            output.extend(jam_pattern.sub("|\n|", line).split("\n"))
        else:
            output.append(line)
    return "\n".join(output)


def spread_inline_formulas(markdown: str) -> str:
    """Put multiple formulas jammed on one line onto separate lines."""
    norm = get_normalization_config()
    if not norm.get("spreadInlineFormulas", True):
        return markdown

    text = markdown
    prev = ""
    while text != prev:
        prev = text
        text = re.sub(r"(\$\$[^$]+\$\$)\s+(\$\$[^$]+\$\$)", r"\1\n\n\2", text)
        text = re.sub(r"(\$[^$\n]+\$)\s+(\$[^$\n]+\$)", r"\1\n\n\2", text)
    return text


def split_display_math_out_of_list_items(markdown: str) -> str:
    lines = markdown.split("\n")
    output: list[str] = []

    for line in lines:
        if not _is_list_line(line) or "$$" not in line:
            output.append(line)
            continue

        marker_match = _LIST_LINE_RE.match(line)
        marker = marker_match.group(0) if marker_match else "- "
        body = line[len(marker) :]
        parts = re.split(r"\n?\s*\$\$([\s\S]+?)\$\$\s*", body)
        if len(parts) == 1:
            output.append(line)
            continue

        output.append(f"{marker}{parts[0].rstrip()}")
        for i in range(1, len(parts), 2):
            math = (parts[i] or "").strip()
            tail = (parts[i + 1] if i + 1 < len(parts) else "").strip()
            if math:
                output.extend(["", f"$${math}$$", ""])
            if tail:
                output.append(f"{marker}{tail}")

    return "\n".join(output)


def prepare_markdown_for_render(markdown: str) -> str:
    """Apply all normalization steps defined in config/markdown/format.json."""
    if not markdown:
        return markdown

    norm = get_normalization_config()
    text = markdown
    for step in norm.get("order", ["math", "tables", "spreadFormulas"]):
        if step == "math":
            text = normalize_markdown_math(text)
        elif step == "tables":
            text = normalize_markdown_tables(text)
        elif step == "spreadFormulas":
            text = spread_inline_formulas(text)
        elif step == "escapeMathBackslashes":
            text = escape_backslashes_in_math_delimiters(text)
        elif step == "splitListDisplayMath":
            text = split_display_math_out_of_list_items(text)
    return text
