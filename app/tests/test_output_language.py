"""Tests for centralized LLM output language policy."""

from services.localization.output_language import (
    augment_system_prompt,
    is_language_learning_context,
    resolve_output_language,
)


def test_default_output_is_chinese():
    policy = resolve_output_language()
    assert policy.code == "zh"
    assert policy.mode == "strict_zh"


def test_stem_template_still_outputs_chinese_for_zh_ui():
    policy = resolve_output_language(
        preferences={"language": "en"},
        ui_locale="zh",
    )
    assert policy.mode == "strict_zh"


def test_language_learner_auto_is_bilingual():
    policy = resolve_output_language(
        preferences={"language": "auto"},
        course_metadata={"template_name": "Language Learner"},
        ui_locale="zh",
    )
    assert policy.mode == "bilingual"
    assert policy.target_language == "en"


def test_explicit_english_on_language_course():
    policy = resolve_output_language(
        preferences={"language": "auto"},
        course_metadata={"template_name": "Language Learner", "tags": ["language"]},
        explicit="en",
    )
    assert policy.mode == "bilingual"
    assert policy.target_language == "en"


def test_augment_system_prompt_appends_once():
    base = "You are a tutor."
    augmented = augment_system_prompt(base, ui_locale="zh")
    assert "简体中文" in augmented
    assert augment_system_prompt(augmented, ui_locale="zh") == augmented


def test_is_language_learning_context_by_tags():
    assert is_language_learning_context(
        preferences={},
        course_metadata={"tags": ["vocabulary", "grammar"]},
    )
