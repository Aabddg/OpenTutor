"""Map layout_preset preference values to workspace block template ids."""

from __future__ import annotations

LAYOUT_PRESET_TO_BLOCK_TEMPLATE: dict[str, str] = {
    "balanced": "course_home",
    "notesFocused": "humanities_scholar",
    "quizFocused": "quick_reviewer",
    "chatFocused": "course_home",
    "fullNotes": "humanities_scholar",
}

# Optional overrides keyed by learning template name
TEMPLATE_NAME_TO_BLOCK_TEMPLATE: dict[str, str] = {
    "STEM Student": "stem_student",
    "Humanities Scholar": "humanities_scholar",
    "Language Learner": "course_home",
    "Visual Learner": "visual_learner",
    "Quick Reviewer": "quick_reviewer",
}


def resolve_block_template_id(
    layout_preset: str | None,
    *,
    template_name: str | None = None,
    block_template_override: str | None = None,
) -> str:
    """Resolve workspace block template id from learning profile hints."""
    if block_template_override:
        return block_template_override
    if template_name and template_name in TEMPLATE_NAME_TO_BLOCK_TEMPLATE:
        return TEMPLATE_NAME_TO_BLOCK_TEMPLATE[template_name]
    preset = (layout_preset or "balanced").strip()
    return LAYOUT_PRESET_TO_BLOCK_TEMPLATE.get(preset, "course_home")
