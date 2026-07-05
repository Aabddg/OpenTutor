"""Learning profile: unified preference resolution for generation and layout."""

from services.learning_profile.contract import (
    GENERATION_DIMENSIONS,
    normalize_preference_value,
    normalize_preferences,
    validate_preference_value,
)
from services.learning_profile.generation_profile import (
    GenerationProfile,
    build_generation_profile,
    build_preference_prompt_block,
)
from services.learning_profile.layout_bridge import (
    LAYOUT_PRESET_TO_BLOCK_TEMPLATE,
    resolve_block_template_id,
)
from services.learning_profile.resolver import LearningProfile, resolve_learning_profile
from services.learning_profile.seeder import (
    archive_course_template_preferences,
    seed_course_template_preferences,
)

__all__ = [
    "GENERATION_DIMENSIONS",
    "GenerationProfile",
    "LearningProfile",
    "LAYOUT_PRESET_TO_BLOCK_TEMPLATE",
    "archive_course_template_preferences",
    "build_generation_profile",
    "build_preference_prompt_block",
    "normalize_preference_value",
    "normalize_preferences",
    "resolve_block_template_id",
    "resolve_learning_profile",
    "seed_course_template_preferences",
    "validate_preference_value",
]
