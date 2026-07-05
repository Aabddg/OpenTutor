"""Auto-generation of flashcards, quiz questions, and learning content."""

import logging
import uuid

import sqlalchemy as sa
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

logger = logging.getLogger(__name__)


async def auto_generate_flashcards(
    db_factory,
    course_id: uuid.UUID,
    user_id: uuid.UUID,
    count: int = 10,
) -> int:
    """Auto-generate flashcards for a course after ingestion.

    Dedup guard: skips if the course already has active flashcard assets.
    """
    from services.generated_assets import save_generated_asset, list_generated_asset_batches

    async with db_factory() as db:
        # Dedup guard -- skip if flashcards already exist for this course
        existing = await list_generated_asset_batches(
            db, user_id=user_id, course_id=course_id, asset_type="flashcards",
        )
        if existing:
            logger.info("Skipping auto-flashcards: %d batches already exist for course %s", len(existing), course_id)
            return 0

        try:
            from services.output_contract import build_generation_context
            from services.spaced_repetition.flashcards import generate_flashcards

            gen_ctx = await build_generation_context(db, course_id, user_id=user_id, explicit="zh")
            cards = await generate_flashcards(
                db, course_id, None, count,
                **gen_ctx.as_llm_kwargs(),
            )
            if not cards:
                return 0

            await save_generated_asset(
                db,
                user_id=user_id,
                course_id=course_id,
                asset_type="flashcards",
                title="自动生成入门闪卡",
                content={"cards": cards},
                metadata={"count": len(cards), "auto_generated": True},
            )
            await db.commit()
            logger.info("Auto-generated %d flashcards for course %s", len(cards), course_id)
            return len(cards)
        except (ConnectionError, TimeoutError) as e:
            logger.warning("Auto flashcard generation network error for course %s: %s", course_id, e)
            return 0
        except (ValueError, RuntimeError, sa.exc.SQLAlchemyError, OSError) as exc:
            logger.exception("Auto flashcard generation failed for course %s", course_id)
            return 0


async def auto_generate_quiz(
    db_factory,
    course_id: uuid.UUID,
    question_count: int = 3,
) -> int:
    """Auto-generate quiz questions for a course after ingestion.

    Dedup guard: skips if the course already has >=3 active quiz questions.
    """
    from models.content import CourseContentTree, INFO_CATEGORIES
    from models.practice import PracticeProblem

    async with db_factory() as db:
        # Dedup guard -- skip if enough quiz questions already exist
        from sqlalchemy import func as sa_func
        existing_count = (await db.execute(
            select(sa_func.count()).select_from(PracticeProblem).where(
                PracticeProblem.course_id == course_id,
                PracticeProblem.is_archived == False,  # noqa: E712
            )
        )).scalar() or 0
        if existing_count >= 3:
            logger.info("Skipping auto-quiz: %d questions already exist for course %s", existing_count, course_id)
            return 0

        try:
            from models.course import Course
            from services.quiz_pipeline import QuizGenerationRequest, run_quiz_generation_with_context

            course_row = await db.execute(select(Course).where(Course.id == course_id))
            course = course_row.scalar_one_or_none()
            if not course:
                return 0
            user_id = course.user_id

            result = await db.execute(
                select(CourseContentTree).where(
                    CourseContentTree.course_id == course_id,
                    CourseContentTree.content.isnot(None),
                )
            )
            nodes = result.scalars().all()

            eligible = [
                n for n in nodes
                if n.content and len(n.content) > 150
                and n.content_category not in INFO_CATEGORIES
            ]
            # Prefer leaf chapters (sections with actual body text).
            parent_ids = {n.parent_id for n in nodes if n.parent_id}
            leaves = [n for n in eligible if n.id not in parent_ids]
            targets = leaves if len(leaves) >= 2 else eligible
            targets.sort(key=lambda n: (n.level, n.order_index))

            problems: list[PracticeProblem] = []
            per_node = max(1, question_count // max(len(targets[:12]), 1))
            for node in targets[:12]:
                if len(problems) >= question_count:
                    break
                request = QuizGenerationRequest(
                    course_id=course_id,
                    content_node_id=node.id,
                    scope="chapter",
                    archive_existing=False,
                    max_questions=per_node,
                )
                outcome = await run_quiz_generation_with_context(
                    db,
                    user_id,
                    request,
                )
                problems.extend(outcome.problems[:per_node])

            added = 0
            for p in problems[:question_count]:
                db.add(p)
                added += 1
            await db.commit()
            logger.info("Auto-generated %d quiz questions for course %s", added, course_id)
            return added
        except (ConnectionError, TimeoutError) as e:
            logger.warning("Auto quiz generation network error for course %s: %s", course_id, e)
            return 0
        except (ValueError, RuntimeError, sa.exc.SQLAlchemyError, OSError) as exc:
            logger.exception("Auto quiz generation failed for course %s", course_id)
            return 0


async def _auto_generate_learning_content(
    db: AsyncSession,
    course_id: uuid.UUID,
    user_id: uuid.UUID,
    nodes: list,
) -> None:
    """Auto-generate practice problems and flashcards for newly ingested content nodes.

    Runs as a fire-and-forget task after content tree creation.
    Only processes nodes with >300 chars of content.
    """
    eligible = [n for n in nodes if n.content and len(n.content) > 300]
    if not eligible:
        return

    from services.quiz_pipeline import QuizGenerationRequest, run_quiz_generation_with_context

    for node in eligible[:20]:  # Cap to avoid excessive processing
        try:
            if not node.content or len(node.content) <= 300:
                continue
            request = QuizGenerationRequest(
                course_id=course_id,
                content_node_id=node.id,
                scope="chapter",
                source="ai_generated",
                archive_existing=False,
                max_questions=3,
            )
            outcome = await run_quiz_generation_with_context(
                db,
                user_id,
                request,
            )
            for problem in outcome.problems[:3]:
                problem.source = "ai_generated"
                problem.source_owner = "ai"
                problem.locked = False
                db.add(problem)

        except (ConnectionError, TimeoutError) as e:
            logger.warning("Auto-generate learning content network error for '%s': %s", node.title, e)
        except (ValueError, KeyError) as e:
            logger.warning("Auto-generate learning content parse error for '%s': %s", node.title, e)
        except (RuntimeError, sa.exc.SQLAlchemyError, OSError) as e:
            logger.exception("Auto-generate learning content unexpected error for '%s'", node.title)

    try:
        await db.flush()
        logger.info("Auto-generated learning content for %d nodes in course %s", len(eligible), course_id)
    except (sa.exc.SQLAlchemyError, OSError) as e:
        logger.exception("Failed to flush auto-generated content")
