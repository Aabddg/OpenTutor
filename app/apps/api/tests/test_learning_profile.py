"""Unit tests for learning profile contract, layout bridge, and generation profile."""

from services.learning_profile.contract import (
    normalize_preference_value,
    normalize_preferences,
    validate_preference_value,
)
from services.learning_profile.generation_profile import build_generation_profile
from services.learning_profile.layout_bridge import resolve_block_template_id


def test_normalize_visual_preference_aliases():
    assert normalize_preference_value("visual_preference", "maximum") == "diagram_heavy"
    assert normalize_preference_value("visual_preference", "minimal") == "text_heavy"


def test_validate_unknown_quiz_difficulty():
    assert validate_preference_value("quiz_difficulty", "medium") is None
    assert validate_preference_value("quiz_difficulty", "impossible") is not None


def test_layout_bridge_preset_mapping():
    assert resolve_block_template_id("notesFocused") == "humanities_scholar"
    assert resolve_block_template_id("quizFocused") == "quick_reviewer"
    assert resolve_block_template_id(None) == "course_home"


def test_layout_bridge_template_name_override():
    assert resolve_block_template_id("balanced", template_name="STEM Student") == "stem_student"


def test_build_generation_profile_maps_quiz_mode():
    prefs = normalize_preferences({
        "note_format": "summary",
        "detail_level": "detailed",
        "explanation_style": "conversational",
        "visual_preference": "text_heavy",
        "quiz_difficulty": "adaptive",
        "language": "zh",
        "layout_preset": "notesFocused",
    })
    profile = build_generation_profile(prefs)
    assert profile.note_format == "summary"
    assert profile.quiz_difficulty == "adaptive"
    assert profile.language == "zh"
