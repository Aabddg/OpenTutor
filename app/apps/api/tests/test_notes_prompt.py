"""Tests for guided note prompt assembly."""

from services.parser.notes import (
    DEFAULT_NOTE_FORMAT,
    FORMAT_PROMPTS,
    READABILITY_RULES,
    build_notes_system_prompt,
)


def test_default_note_format_is_guided():
    assert DEFAULT_NOTE_FORMAT == "guided"
    assert "guided" in FORMAT_PROMPTS


def test_guided_prompt_includes_required_sections():
    prompt = FORMAT_PROMPTS["guided"]
    for heading in (
        "一句话听懂",
        "用一个比喻理解",
        "流程怎么走",
        "分步搞懂",
        "自测一下",
        "本章带走",
    ):
        assert heading in prompt
    assert "[!IMPORTANT]" in prompt
    assert "[!TIP]" in prompt


def test_build_notes_system_prompt_includes_readability_and_guided():
    system = build_notes_system_prompt(note_format="guided")
    assert "Readability" in system
    assert READABILITY_RULES.splitlines()[0] in system
    assert "一句话听懂" in system
    assert "[!TIP]" in system


def test_build_notes_system_prompt_conversational_default():
    system = build_notes_system_prompt(note_format="guided")
    assert "conversational" in system.lower()
