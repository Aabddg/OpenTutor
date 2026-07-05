#!/usr/bin/env python3
"""Regenerate chapter-scoped quiz questions for every navigable chapter in a course."""

from __future__ import annotations

import argparse
import asyncio
import logging
import sys
import uuid
from pathlib import Path

logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s")
logger = logging.getLogger(__name__)

API_ROOT = Path(__file__).resolve().parents[1] / "apps" / "api"
if str(API_ROOT) not in sys.path:
    sys.path.insert(0, str(API_ROOT))


async def main() -> None:
    parser = argparse.ArgumentParser(description="Regenerate quizzes for all course chapters")
    parser.add_argument("course_id", type=uuid.UUID, help="Course UUID")
    parser.add_argument(
        "--mode",
        default="course_following",
        choices=["course_following", "self_paced", "exam_prep", "maintenance"],
    )
    args = parser.parse_args()

    from database import async_session
    from models.course import Course
    from models.user import User
    from services.llm.readiness import ensure_llm_ready
    from services.quiz_pipeline import QuizGenerationOutcome, QuizGenerationRequest, run_quiz_generation_with_context
    from services.quiz_pipeline.chapters import list_navigable_chapters
    from services.quiz_pipeline.persister import archive_all_course_practice_problems, persist_quiz_outcome
    from sqlalchemy import select

    await ensure_llm_ready("Quiz generation")

    async with async_session() as db:
        course_result = await db.execute(select(Course).where(Course.id == args.course_id))
        course = course_result.scalar_one_or_none()
        if not course:
            raise SystemExit(f"Course not found: {args.course_id}")

        user_result = await db.execute(select(User).where(User.id == course.user_id))
        user = user_result.scalar_one_or_none()
        if not user:
            raise SystemExit(f"Course owner not found for course {args.course_id}")

        chapters = await list_navigable_chapters(db, args.course_id)
        if not chapters:
            raise SystemExit("No navigable chapters found")

        archived = await archive_all_course_practice_problems(db, args.course_id)
        await db.flush()
        logger.info("Archived %d existing question(s)", archived)

        logger.info("Regenerating quizzes for %d chapters in course %s", len(chapters), course.name)

        outcome = QuizGenerationOutcome()
        for index, chapter in enumerate(chapters, start=1):
            title = chapter.title or str(chapter.id)
            logger.info("[%d/%d] %s", index, len(chapters), title)
            request = QuizGenerationRequest(
                course_id=args.course_id,
                content_node_id=chapter.id,
                scope="chapter",
                mode=args.mode,
                archive_existing=True,
            )
            chapter_outcome = await run_quiz_generation_with_context(db, user.id, request)
            outcome.extend(chapter_outcome)
            logger.info(
                "  -> created %d, failures %d, warnings %d",
                len(chapter_outcome.problems),
                len(chapter_outcome.node_failures),
                len(chapter_outcome.warnings),
            )

        await persist_quiz_outcome(db, args.course_id, outcome)
        logger.info(
            "Done: %d problems created across %d chapters (%d failures)",
            len(outcome.problems),
            len(chapters),
            len(outcome.node_failures),
        )


if __name__ == "__main__":
    asyncio.run(main())
