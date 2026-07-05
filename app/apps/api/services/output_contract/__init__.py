"""Unified output contracts for LLM-generated learning content."""

from services.output_contract.flashcard_contract import normalize_flashcard_batch
from services.output_contract.generation_context import GenerationContext, build_generation_context
from services.output_contract.quiz_spec import QUIZ_OUTPUT_TYPE_SPEC, QUIZ_REPAIR_RULES

__all__ = [
    "GenerationContext",
    "QUIZ_OUTPUT_TYPE_SPEC",
    "QUIZ_REPAIR_RULES",
    "build_generation_context",
    "normalize_flashcard_batch",
]
