"""Organize flat imported chapters into outline + grouped modules (GitBook-style IA)."""

from __future__ import annotations

import logging
import re
import uuid
from dataclasses import dataclass

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from models.content import CourseContentTree
from services.ingestion.content_normalize import (
    _github_repo_name,
    infer_root_title,
    is_mostly_english,
)

logger = logging.getLogger(__name__)

OUTLINE_TITLE = "课程大纲"
OUTLINE_MARKER = "__course_outline__"

# English section title → 中文（保留英文时可拼成「中文（English）」）
_SECTION_TITLE_ZH: dict[str, str] = {    "what's new in v2.0": "v2.0 新特性",
    "what's new": "新特性",
    "intelligent design system generation": "智能设计系统生成",
    "design system generator": "设计系统生成器",
    "how design system generation works": "设计系统生成流程",
    "how it works": "工作原理",
    "examples": "示例",
    "features": "功能概览",
    "available styles (67)": "可用 UI 风格（67 种）",
    "available styles": "可用 UI 风格",
    "installation": "安装指南",
    "prerequisites": "环境准备",
    "usage": "使用方式",
    "design system generated": "设计系统输出说明",
    "supported stacks": "支持的技术栈",
    "design system command (advanced)": "设计系统命令（进阶）",
    "architecture & contributing": "架构与贡献",
    "architecture and contributing": "架构与贡献",
    "star history": "项目星标趋势",
    "license": "开源许可",
    "overview": "概述",
    "introduction": "引言",
    "getting started": "快速开始",
    "quick start": "快速开始",
    "configuration": "配置说明",
    "troubleshooting": "故障排查",
    "api reference": "API 参考",
}

_MODULE_RULES: tuple[tuple[str, tuple[str, ...]], ...] = (
    ("模块一：项目概述", ("what's new", "overview", "introduction", "ui ux pro max", "example")),
    ("模块二：设计系统核心", ("design system", "generation works", "design system generated", "intelligent")),
    ("模块三：功能与风格", ("features", "available styles", "supported stacks", "style")),
    ("模块四：安装与使用", ("installation", "prerequisite", "usage", "how it works")),
    ("模块五：进阶与贡献", (
        "command", "advanced", "architecture", "contributing", "clone", "sync", "build",
        "create pr", "star history", "license", "make changes", "understand the structure",
        "了解项目结构", "克隆仓库", "同步 cli", "构建并测试", "创建 pull request",
        "修改 src", "pull request",
    )),
)

# 章节一句话说明（不依赖正文截取，避免表格/ASCII 垃圾混进大纲）
_SECTION_BLURBS: dict[str, str] = {
    "example": "按行业与产品类型整理的 UI/UX 设计示例",
    "what's new": "版本更新要点与新能力概览",
    "design system generator": "AI 设计系统生成器的定位与输入输出",
    "how design system generation works": "从需求到设计系统的推理与生成流程",
    "design system generated": "生成结果包含哪些设计令牌与规范",
    "design system command": "命令行进阶用法与参数说明",
    "features": "技能包提供的核心功能一览",
    "available styles": "67 种 UI 风格及适用场景",
    "supported stacks": "Web / 移动端 / 桌面等栈的设计指引",
    "installation": "在 Claude、Cursor 等环境中的安装步骤",
    "prerequisites": "运行搜索脚本所需的 Python 等环境",
    "usage": "Skill 模式、命令模式等日常使用方式",
    "architecture": "模板化生成架构与贡献流程",
    "understand the structure": "源码、CLI 与模板目录结构",
    "了解项目结构": "源码、CLI 与模板目录结构",
    "create pr": "提交贡献时的分支与 PR 规范",
    "创建 pull request": "提交贡献时的分支与 PR 规范",
    "star history": "项目关注度与版本演进参考",
    "clone": "获取源码与本地开发环境",
    "sync": "将 src 变更同步到 CLI 并验证",
    "build": "构建与测试 CLI 工具",
    "license": "开源协议与使用边界",
    "how it works": "整体工作原理与数据流",
}


@dataclass
class _SectionRef:
    node: CourseContentTree
    localized_title: str


@dataclass
class _ModuleBucket:
    title: str
    sections: list[_SectionRef]


def _normalize_title_key(title: str) -> str:
    return re.sub(r"\s+", " ", (title or "").strip().lower())


_ENGLISH_IN_PARENS = re.compile(r"[（(]([A-Za-z][^()（）]*)[)）]")
_TRAILING_ENGLISH = re.compile(
    r"[（(]([A-Za-z](?:[^()（）]|\([^)]*\))*)[)）]\s*$"
)


def _extract_english_core(title: str) -> str:
    """Innermost / trailing English segment, including titles like Foo (Bar)."""
    text = (title or "").strip()
    work = text
    for _ in range(5):
        trailing = _TRAILING_ENGLISH.search(work)
        if trailing:
            return trailing.group(1).strip()
        if work.endswith("）"):
            work = work[:-1]
            continue
        break
    matches = list(_ENGLISH_IN_PARENS.finditer(text))
    if matches:
        return matches[-1].group(1).strip()
    return text


def _lookup_zh_title(english_key: str) -> str | None:
    variants = [
        english_key,
        re.sub(r"\s*\([^)]*\)\s*$", "", english_key).strip(),
    ]
    for variant in variants:
        key = _normalize_title_key(variant)
        for pattern, zh in _SECTION_TITLE_ZH.items():
            if key == pattern or key.startswith(pattern):
                return zh
    return None


def localize_section_title(title: str) -> str:
    """Map common English README headings to bilingual Chinese titles."""
    raw = (title or "").strip()
    if not raw:
        return "未命名章节"

    if re.search(r"[\u4e00-\u9fff]", raw):
        english = _extract_english_core(raw)
        if english and re.match(r"^[A-Za-z]", english):
            zh = _lookup_zh_title(english)
            if zh:
                return f"{zh}（{english}）"[:120]

    key = _normalize_title_key(raw)
    for pattern, zh in _SECTION_TITLE_ZH.items():
        if key == pattern or key.startswith(pattern):
            return f"{zh}（{raw}）" if raw.lower() != zh.lower() else zh

    # Numbered contributor steps: "1. Clone the repository"
    step = re.match(r"^(\d+)\.\s+(.+)$", raw)
    if step:
        step_title = step.group(2).strip()
        step_key = _normalize_title_key(step_title)
        for pattern, zh in _SECTION_TITLE_ZH.items():
            if step_key == pattern or step_key.startswith(pattern):
                return f"{step.group(1)}. {zh}"
        short_map = {
            "clone the repository": "克隆仓库",
            "understand the structure": "了解项目结构",
            "make changes in src/ui-ux-pro-max/": "修改 src/ui-ux-pro-max 源码",
            "sync to cli and test locally": "同步 CLI 并本地测试",
            "build and test cli": "构建并测试 CLI",
            "create pr (never push directly to main)": "创建 Pull Request",
            "了解项目结构": "了解项目结构",
            "创建 pull request": "创建 Pull Request",
        }
        for pattern, zh in short_map.items():
            if step_key == pattern or step_key.startswith(pattern):
                return f"{step.group(1)}. {zh}"

    if re.search(r"[\u4e00-\u9fff]", raw):
        return raw[:120]

    if re.match(r"^[a-zA-Z0-9\s\-&\(\)\.\':,/]+$", raw):
        return f"{raw}（待阅）"

    return raw[:120]


def _classify_module(title: str) -> str:
    key = _normalize_title_key(title)
    for module_title, keywords in _MODULE_RULES:
        if any(kw in key for kw in keywords):
            return module_title
    return "模块六：其他内容"


def _is_learning_leaf(node: CourseContentTree, parent_node_ids: set[uuid.UUID]) -> bool:
    content_len = len(node.content or "")
    if content_len < 120:
        return False
    if node.id in parent_node_ids:
        return False
    return True


def _is_poor_summary(text: str) -> bool:
    """True when scraped preview is unsuitable for the outline card."""
    if not text or len(text.strip()) < 12:
        return True
    if re.search(r"\|[\s\-:|]+\|", text):
        return True
    if re.search(r"[-_=]{4,}", text):
        return True
    if text.count("|") >= 3:
        return True
    if re.match(r"^\d+[.)]\s*$", text.strip()):
        return True
    lowered = text.lower()
    if "skip to content" in lowered or "star history" in lowered and len(text) > 80:
        return True
    return False


def _summary_line(content: str, *, max_len: int = 72) -> str:
    text = re.sub(r"\s+", " ", (content or "").strip())
    text = re.sub(r"^#+\s*", "", text)
    if _is_poor_summary(text):
        return ""
    if len(text) <= max_len:
        return text
    return text[: max_len - 1].rstrip() + "…"


def _section_description(localized_title: str, raw_title: str, content: str) -> str:
    """One-line chapter blurb: curated map first, clean content fallback."""
    for key, blurb in _SECTION_BLURBS.items():
        hay = _normalize_title_key(f"{localized_title} {raw_title}")
        if key in hay:
            return blurb

    preview = _summary_line(content)
    if preview and not is_mostly_english(preview):
        return preview
    if preview and len(preview) <= 48 and not _is_poor_summary(preview):
        return preview

    return "详见本章正文"


def _course_display_name(source_file: str, course_label: str) -> str:
    repo = _github_repo_name(source_file or "")
    if repo:
        slug = repo.split("/")[-1] if "/" in repo else repo
        readable = slug.replace("-", " ").replace("_", " ").strip()
        if "ui ux pro max" in readable.lower():
            return "UI UX Pro Max 设计技能包"
        return f"{readable.title()} 课程"
    if course_label and course_label not in {"导入章节", "章节内容"}:
        return course_label
    return "本课程"


def _format_source_citation(source_file: str) -> str:
    if not source_file:
        return "导入资料"
    repo = _github_repo_name(source_file)
    if repo:
        return f"GitHub · `{repo}`"
    text = source_file.strip()
    if len(text) > 72:
        return text[:69] + "…"
    return text


def _build_outline_markdown(
    course_label: str,
    source_file: str,
    modules: list[_ModuleBucket],
) -> str:
    display_name = _course_display_name(source_file, course_label)
    source_citation = _format_source_citation(source_file)

    lines = [
        "## 关于本课程",
        "",
        f"**{display_name}** 是从 {source_citation} 整理而成的结构化学习路径。",
        "内容涵盖 UI/UX 设计智能、设计系统生成，以及 Cursor / Claude 等工作流集成。",
        "",
        "## 你将学到什么",
        "",
        "- 理解项目解决的问题、适用平台与技术栈",
        "- 掌握 AI 设计系统生成流程与输出结构",
        "- 熟悉功能特性、UI 风格库与栈级设计指引",
        "- 完成安装配置并在 AI 助手中实际使用",
        "",
        "## 学习路径",
        "",
        "建议 **按模块顺序** 学习：左侧目录已按模块分组，点击章节标题即可进入正文。",
        "",
    ]

    for module in modules:
        if module.title == "模块六：其他内容":
            continue
        section_lines: list[str] = []
        for section in module.sections:
            desc = _section_description(
                section.localized_title,
                section.node.title or "",
                section.node.content or "",
            )
            if desc == "详见本章正文":
                continue
            section_lines.append(f"- **{section.localized_title}** — {desc}")
        if not section_lines:
            continue
        lines.extend([f"### {module.title}", ""])
        lines.extend(section_lines)
        lines.append("")

    return "\n".join(lines).strip()

async def organize_course_outline(db: AsyncSession, course_id: uuid.UUID) -> dict:
    """Insert a 课程大纲 node and group leaf sections under module containers."""
    result = await db.execute(
        select(CourseContentTree)
        .where(CourseContentTree.course_id == course_id)
        .order_by(CourseContentTree.level, CourseContentTree.order_index, CourseContentTree.created_at)
    )
    nodes = list(result.scalars().all())
    if len(nodes) < 3:
        return {"outline": False, "modules": 0, "renamed": 0}

    child_parent_ids = {n.parent_id for n in nodes if n.parent_id}
    parent_node_ids = {pid for pid in child_parent_ids if pid}
    leaves = [n for n in nodes if _is_learning_leaf(n, parent_node_ids)]
    if len(leaves) < 3:
        return {"outline": False, "modules": 0, "renamed": 0}

    # Pick structural root (empty container).
    root = next((n for n in nodes if n.parent_id is None), nodes[0])
    source_file = root.source_file or leaves[0].source_file or ""
    course_label = infer_root_title(source_file, leaves[0].content or "")

    renamed = 0
    section_refs: list[_SectionRef] = []
    for leaf in leaves:
        meta = leaf.metadata_ if isinstance(leaf.metadata_, dict) else {}
        if meta.get(OUTLINE_MARKER) or meta.get("module_container"):
            continue
        if (leaf.title or "").strip() == OUTLINE_TITLE:
            continue
        if (leaf.title or "").startswith("模块") and leaf.id in parent_node_ids:
            continue

        localized = localize_section_title(leaf.title or "")
        if localized != (leaf.title or ""):
            leaf.title = localized
            renamed += 1
        section_refs.append(_SectionRef(node=leaf, localized_title=localized))

    if root.title and root.title != OUTLINE_TITLE:
        root_localized = localize_section_title(root.title)
        if root_localized != root.title:
            root.title = root_localized
            renamed += 1

    # Bucket sections into modules.
    buckets: dict[str, list[_SectionRef]] = {}
    for ref in section_refs:
        module_title = _classify_module(ref.node.title or ref.localized_title)
        buckets.setdefault(module_title, []).append(ref)

    ordered_modules: list[_ModuleBucket] = []
    seen = set()
    for module_title, _ in _MODULE_RULES:
        if module_title in buckets:
            ordered_modules.append(_ModuleBucket(title=module_title, sections=buckets[module_title]))
            seen.add(module_title)
    for title, sections in buckets.items():
        if title not in seen:
            ordered_modules.append(_ModuleBucket(title=title, sections=sections))

    # Remove old outline / module containers from prior runs.
    stale_ids: list[uuid.UUID] = []
    for node in nodes:
        meta = node.metadata_ if isinstance(node.metadata_, dict) else {}
        is_module = (node.title or "").startswith("模块") and node.id in parent_node_ids
        if meta.get(OUTLINE_MARKER) or is_module:
            stale_ids.append(node.id)
    if stale_ids:
        from models.practice import PracticeProblem
        from sqlalchemy import delete as sa_delete

        await db.execute(
            PracticeProblem.__table__.update()
            .where(PracticeProblem.content_node_id.in_(stale_ids))
            .values(content_node_id=None)
        )
        await db.execute(
            CourseContentTree.__table__.update()
            .where(CourseContentTree.id.in_(stale_ids))
            .values(parent_id=None)
        )
        await db.execute(
            CourseContentTree.__table__.update()
            .where(CourseContentTree.parent_id.in_(stale_ids))
            .values(parent_id=root.id)
        )
        await db.execute(sa_delete(CourseContentTree).where(CourseContentTree.id.in_(stale_ids)))
        await db.flush()
        nodes = [n for n in nodes if n.id not in stale_ids]

    # Create outline node.
    outline = CourseContentTree(
        id=uuid.uuid4(),
        course_id=course_id,
        parent_id=root.id,
        title=OUTLINE_TITLE,
        level=root.level + 1,
        order_index=0,
        content=_build_outline_markdown(course_label, source_file, ordered_modules),
        source_file=source_file,
        source_type=root.source_type or "url",
        content_category=root.content_category,
        metadata_={OUTLINE_MARKER: True},
    )
    db.add(outline)

    # Create module containers and reparent leaves.
    order_index = 1
    modules_created = 0
    for module in ordered_modules:
        if not module.sections:
            continue
        module_node = CourseContentTree(
            id=uuid.uuid4(),
            course_id=course_id,
            parent_id=root.id,
            title=module.title,
            level=root.level + 1,
            order_index=order_index,
            content=None,
            source_file=source_file,
            source_type=root.source_type or "url",
            content_category=root.content_category,
            metadata_={"module_container": True},
        )
        db.add(module_node)
        modules_created += 1
        order_index += 1

        await db.flush()

        for sec_index, ref in enumerate(module.sections):
            ref.node.parent_id = module_node.id
            ref.node.level = module_node.level + 1
            ref.node.order_index = sec_index

    if root.title and root.title != OUTLINE_TITLE and not re.search(r"[\u4e00-\u9fff]", root.title or ""):
        root.title = course_label

    await db.commit()
    logger.info(
        "Organized course %s: outline + %d modules, %d titles localized",
        course_id,
        modules_created,
        renamed,
    )
    return {"outline": True, "modules": modules_created, "renamed": renamed, "sections": len(section_refs)}
