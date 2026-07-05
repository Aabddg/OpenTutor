"""Auto-generation of AI notes for content nodes after ingestion."""

import logging
import uuid

from sqlalchemy import select

logger = logging.getLogger(__name__)


async def auto_generate_notes(
    db_factory,
    course_id: uuid.UUID,
    user_id: uuid.UUID,
) -> int:
    """Phase 4: Auto-generate AI notes for content nodes after ingestion."""
    from models.content import CourseContentTree
    from services.parser.notes import restructure_notes
    from services.generated_assets import save_generated_asset, list_generated_asset_batches

    async with db_factory() as db:
        existing = await list_generated_asset_batches(
            db, user_id=user_id, course_id=course_id, asset_type="notes",
        )
        if existing:
            logger.info(
                "Skipping auto-notes: %d batches already exist for course %s",
                len(existing), course_id,
            )
            return 0

        # Get content nodes with substantial content
        result = await db.execute(
            select(CourseContentTree).where(
                CourseContentTree.course_id == course_id,
                CourseContentTree.content.isnot(None),
            )
        )
        nodes = result.scalars().all()

        # Filter to nodes with meaningful content (>200 chars)
        eligible = [n for n in nodes if n.content and len(n.content) > 200]
        if not eligible:
            return 0

        from services.output_contract import build_generation_context
        from services.ingestion.content_normalize import prepare_content_for_display

        gen_ctx = await build_generation_context(db, course_id, user_id=user_id)
        llm_kwargs = gen_ctx.as_llm_kwargs()
        generation = gen_ctx.generation
        note_format = generation.note_format if generation else "guided"
        visual_pref = generation.visual_preference if generation else "auto"

        generated = 0
        # Process top 5 nodes in parallel for speed (30s target)
        import asyncio as _asyncio

        async def _gen_one(node):
            try:
                content_trimmed = prepare_content_for_display(
                    node.content[:4000] if node.content else "",
                    source_file=node.source_file or "",
                )
                ai_content = await _asyncio.wait_for(
                    restructure_notes(
                        content_trimmed,
                        node.title,
                        note_format=note_format,
                        visual_preference=visual_pref,
                        preferences=llm_kwargs.get("preferences"),
                        course_metadata=llm_kwargs.get("course_metadata"),
                        output_policy=llm_kwargs.get("output_policy"),
                        detail_level=generation.detail_level if generation else None,
                        explanation_style=generation.explanation_style if generation else None,
                    ),
                    timeout=20,
                )
                if ai_content and len(ai_content) > 50:
                    return (node, ai_content)
            except _asyncio.TimeoutError:
                logger.warning("Auto-generate notes timed out for '%s'", node.title)
            except (ConnectionError, TimeoutError) as e:
                logger.warning("Auto-generate notes network error for '%s': %s", node.title, e)
            except (ValueError, RuntimeError) as e:
                logger.exception("Auto-generate notes unexpected error for '%s'", node.title)
            except Exception as e:
                logger.exception("Auto-generate notes failed for '%s'", node.title)
            return None

        results = await _asyncio.gather(*[_gen_one(n) for n in eligible[:5]], return_exceptions=True)
        for res in results:
            if isinstance(res, BaseException):
                logger.warning("Auto-generate gather returned exception: %s", res)
                continue
            if res:
                node, ai_content = res
                await save_generated_asset(
                    db,
                    user_id=user_id,
                    course_id=course_id,
                    asset_type="notes",
                    title=node.title,
                    content={"markdown": ai_content},
                    metadata={
                        "source_node_id": str(node.id),
                        "auto_generated": True,
                        "format": note_format,
                    },
                )
                generated += 1
                logger.info("Auto-generated notes for node '%s'", node.title)

        await db.commit()

    logger.info("Auto-generated notes: %d/%d nodes processed", generated, len(eligible))
    return generated
