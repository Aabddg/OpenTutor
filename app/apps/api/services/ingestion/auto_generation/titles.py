"""AI title summarization for content nodes with meaningless filenames."""

import logging
import uuid

from sqlalchemy import select

from services.ingestion.content_normalize import (
    infer_fallback_section_title,
    infer_root_title,
    is_poor_title,
)
from services.ingestion.outline_organizer import localize_section_title
from services.llm.router import get_llm_client
from services.localization.output_language import (
    augment_system_prompt,
    load_course_language_context,
    resolve_output_language,
)
from services.localization.request_locale import get_request_ui_locale

logger = logging.getLogger(__name__)


async def auto_summarize_titles(
    db_factory,
    course_id: uuid.UUID,
    user_id: uuid.UUID | None = None,
) -> int:
    """Use AI to generate clean Chinese titles for nodes with poor scraped titles."""
    from models.content import CourseContentTree

    updated = 0
    async with db_factory() as db:
        course_metadata = await load_course_language_context(db, course_id)
        policy = resolve_output_language(
            course_metadata=course_metadata,
            ui_locale=get_request_ui_locale(),
        )

        result = await db.execute(
            select(CourseContentTree).where(
                CourseContentTree.course_id == course_id,
            ).order_by(CourseContentTree.level, CourseContentTree.order_index)
        )
        nodes = result.scalars().all()

        client = None
        for node in nodes:
            title = node.title or ""

            localized = localize_section_title(title)
            if localized != title and not is_poor_title(localized):
                node.title = localized
                updated += 1
                continue

            if not is_poor_title(title):
                continue

            content_preview = (node.content or "")[:800]
            if not content_preview:
                child_result = await db.execute(
                    select(CourseContentTree).where(
                        CourseContentTree.parent_id == node.id,
                        CourseContentTree.content.isnot(None),
                    ).limit(1)
                )
                child = child_result.scalar_one_or_none()
                if child:
                    content_preview = (child.content or "")[:800]

            source_label = node.source_file or title

            if not content_preview or len(content_preview) < 30:
                fallback = infer_root_title(source_label, content_preview)
                if fallback != title:
                    node.title = fallback
                    updated += 1
                continue

            try:
                if client is None:
                    client = get_llm_client("fast")
                system_prompt = augment_system_prompt(
                    "你是课程内容编辑。根据正文生成简短、准确的中文章节标题。"
                    "只输出标题本身，不要引号、不要解释。",
                    course_metadata=course_metadata,
                    policy=policy,
                )
                prompt = (
                    f"原始标题：{title}\n"
                    f"来源：{source_label}\n"
                    f"正文预览：\n{content_preview[:600]}\n\n"
                    "请输出一个不超过 30 个汉字的中文标题。"
                )
                new_title, _ = await client.extract(system_prompt, prompt)
                new_title = new_title.strip().strip('"\'""''')
                if new_title and 2 < len(new_title) < 100 and not is_poor_title(new_title):
                    node.title = new_title
                    updated += 1
                    logger.info("Renamed '%s' → '%s'", title[:60], new_title)
                    continue
            except (ConnectionError, TimeoutError) as e:
                logger.warning("AI title generation network error for '%s': %s", title, e)
            except (ValueError, RuntimeError):
                logger.exception("AI title generation unexpected error for '%s'", title)

            fallback = infer_fallback_section_title(source_label, content_preview)
            if fallback != title:
                node.title = fallback
                updated += 1

        await db.commit()

    logger.info("AI title summarization: %d nodes renamed", updated)
    return updated
