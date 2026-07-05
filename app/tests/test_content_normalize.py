from services.ingestion.content_normalize import (
    is_mostly_english,
    needs_content_localization,
    normalize_ingestion_markdown,
)


SAMPLE_GITHUB_SCRAPE = """
Skip to content You signed in with another tab or window. Reload to refresh your session.
.claude-plugin/
.cursor/
README.md
LICENSE
# UI UX Pro Max

An AI skill that provides design intelligence for building professional UI/UX.
"""


def test_normalize_ingestion_strips_github_boilerplate():
    cleaned = normalize_ingestion_markdown(SAMPLE_GITHUB_SCRAPE)
    assert "skip to content" not in cleaned.lower()
    assert "you signed in" not in cleaned.lower()
    assert ".claude-plugin" not in cleaned
    assert "UI UX Pro Max" in cleaned
    assert "design intelligence" in cleaned


def test_needs_content_localization_detects_english_scrape():
    assert needs_content_localization(SAMPLE_GITHUB_SCRAPE) is True


def test_is_mostly_english():
    assert is_mostly_english("This is a long English paragraph about design systems.") is True
    assert is_mostly_english("这是一段中文学习材料，介绍 UI 设计的基础概念。") is False


def test_normalize_does_not_hang_on_ascii_box_lines():
    """Regression: decorative +---+ lines must not trigger regex backtracking."""
    import time

    decorative = "+--- TARGET: Serenity Spa - RECOMMENDED DESIGN SYSTEM ---+\n" * 40
    body = "# UI UX Pro Max\n\nDesign intelligence for professional UI/UX.\n"
    sample = decorative + body
    started = time.perf_counter()
    cleaned = normalize_ingestion_markdown(sample)
    elapsed = time.perf_counter() - started
    assert elapsed < 2.0
    assert "UI UX Pro Max" in cleaned
