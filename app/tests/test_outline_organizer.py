from services.ingestion.outline_organizer import (
    _ModuleBucket,
    _SectionRef,
    _build_outline_markdown,
    _is_poor_summary,
    _section_description,
    localize_section_title,
)


class _FakeNode:
    def __init__(self, title: str, content: str = "") -> None:
        self.title = title
        self.content = content


def test_localize_short_english_section_titles():
    assert "功能概览" in localize_section_title("Features")
    assert "安装指南" in localize_section_title("Installation")
    assert "设计系统生成器" in localize_section_title("Design System Generator")


def test_localize_numbered_contributor_steps():
    assert localize_section_title("1. Clone the repository").startswith("1. 克隆")


def test_poor_summary_detects_table_junk():
    assert _is_poor_summary("———————————— 1.")
    assert _is_poor_summary("| Style | Best For | 1 Minimalism |")


def test_section_description_uses_curated_blurb():
    desc = _section_description(
        "设计系统生成流程（How Design System Generation Works）",
        "How Design System Generation Works",
        "———————————— 1.",
    )
    assert "流程" in desc
    assert "——" not in desc


def test_localize_skips_already_bilingual_titles():
    assert localize_section_title("示例（Examples）") == "示例（Examples）"


def test_localize_repairs_nested_bilingual_titles():
    assert localize_section_title("示例（示例（Examples））") == "示例（Examples）"
    assert localize_section_title(
        "设计系统生成器（设计系统生成器（Design System Generator））"
    ) == "设计系统生成器（Design System Generator）"


def test_build_outline_markdown_is_structured_and_clean():
    modules = [
        _ModuleBucket(
            title="模块二：设计系统核心",
            sections=[
                _SectionRef(
                    node=_FakeNode(
                        "How Design System Generation Works",
                        "———————— 1. Reasoning engine",
                    ),
                    localized_title="设计系统生成流程（How Design System Generation Works）",
                ),
            ],
        ),
    ]
    md = _build_outline_markdown(
        "导入章节",
        "https://github.com/Aabddg/ui-ux-pro-max-skill",
        modules,
    )
    assert "## 学习路径" in md
    assert "UI UX Pro Max" in md
    assert "GitHub · `Aabddg/ui-ux-pro-max-skill`" in md
    assert "- **设计系统生成流程" in md
    assert "————————" not in md
    assert "1. **" not in md
