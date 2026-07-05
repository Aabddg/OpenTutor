from services.ingestion.section_segment import (
    inject_section_headings,
    prepare_markdown_for_tree,
    strip_degenerate_heading_lines,
)
from services.parser.pdf import _markdown_to_tree


GITHUB_LIKE_SAMPLE = """
Skip to content
Reload to refresh your session.
#
#
UI UX Pro Max
An AI skill that provides design intelligence for building professional UI/UX across multiple platforms.

What's New in v2.0
Intelligent Design System Generation
The flagship feature of v2.0 is the Design System Generator.

Features
67 UI Styles covering glassmorphism, minimalism, and bento grids.

Installation
npm install -g uipro-cli
uipro init --ai cursor

Usage
The skill activates automatically when you request UI/UX work.
"""


def test_strip_degenerate_hash_lines():
    text = "Intro\n#\n#\nBody"
    assert strip_degenerate_heading_lines(text) == "Intro\n\nBody"


def test_inject_section_headings_for_readme():
    cleaned = strip_degenerate_heading_lines(GITHUB_LIKE_SAMPLE)
    result = inject_section_headings(cleaned)
    assert "## Features" in result or "## Installation" in result
    assert "What's New" in result


def test_prepare_markdown_builds_multi_chapter_tree():
    import uuid

    course_id = uuid.uuid4()
    prepared = prepare_markdown_for_tree(GITHUB_LIKE_SAMPLE, source_file="github.com/org/repo")
    nodes = _markdown_to_tree(prepared, course_id, "github.com/org/repo")
    with_content = [n for n in nodes if n.content and len(n.content) > 40]
    assert len(with_content) >= 4
