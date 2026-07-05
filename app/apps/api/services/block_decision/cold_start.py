"""Cold-start layout computation — maps document type to an initial block layout.

When a user uploads their first document, this module computes a sensible
default layout based on the document classification.

Fixed-IA default: course home uses chapter_list + progress only.
Practice, graph, and analytics live on dedicated routes.
"""

from __future__ import annotations

# Fixed course-home block set (Coursera/Khan-style hub)
COURSE_HOME_BLOCKS: list[str] = ["chapter_list", "progress"]

# Document type -> layout mapping
DOC_TYPE_LAYOUT: dict[str, dict] = {
    "textbook": {
        "mode": "course_following",
        "blocks": COURSE_HOME_BLOCKS,
        "primary": "chapter_list",
    },
    "lecture_slides": {
        "mode": "course_following",
        "blocks": COURSE_HOME_BLOCKS,
        "primary": "chapter_list",
    },
    "assignment": {
        "mode": "self_paced",
        "blocks": ["chapter_list", "progress", "plan"],
        "primary": "plan",
    },
    "exam_schedule": {
        "mode": "exam_prep",
        "blocks": COURSE_HOME_BLOCKS,
        "primary": "chapter_list",
    },
    "syllabus": {
        "mode": "course_following",
        "blocks": COURSE_HOME_BLOCKS,
        "primary": "chapter_list",
    },
    "notes": {
        "mode": "self_paced",
        "blocks": COURSE_HOME_BLOCKS,
        "primary": "chapter_list",
    },
    "other": {
        "mode": "course_following",
        "blocks": COURSE_HOME_BLOCKS,
        "primary": "chapter_list",
    },
}

# Minimum practice attempts before LECTOR can generate meaningful review sessions
LECTOR_MIN_PRACTICE = 5


def compute_cold_start_layout(
    doc_category: str,
    loom_concept_count: int = 0,
    practice_count: int = 0,
) -> dict:
    """Compute a cold-start block layout from document classification.

    Parameters
    ----------
    doc_category : str
        Document classification (textbook, lecture_slides, etc.)
    loom_concept_count : int
        Number of concepts extracted by LOOM (reserved for future use)
    practice_count : int
        Number of practice attempts the student has completed for this course

    Returns a dict with keys: mode, blocks (list of block specs), cold_start.
    """
    _ = loom_concept_count  # graph lives on /graph, not the course home grid
    spec = DOC_TYPE_LAYOUT.get(doc_category, DOC_TYPE_LAYOUT["other"])
    blocks = []
    for i, bt in enumerate(spec["blocks"]):
        size = "large" if bt == spec["primary"] else ("full" if bt == "chapter_list" else "small")
        blocks.append({"type": bt, "size": size, "source": "template"})

    return {
        "mode": spec["mode"],
        "blocks": blocks,
        "columns": 1,
        "templateId": "course_home",
        "cold_start": True,
        "layout_mode": "fixed",
    }
