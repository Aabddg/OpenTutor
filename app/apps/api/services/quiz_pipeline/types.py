"""Shared types for the quiz generation pipeline."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Literal
import uuid

from models.practice import PracticeProblem

QuizScope = Literal["chapter", "course", "topic"]
QuizSource = Literal["extracted", "generated", "ai_generated"]


@dataclass
class EvidenceChunk:
    text: str
    node_id: str | None = None
    chunk_index: int = 0
    source: str = "content"  # content | notes | search


@dataclass
class EvidenceBundle:
    title: str
    content_text: str
    chunks: list[EvidenceChunk] = field(default_factory=list)
    content_node_id: uuid.UUID | None = None
    warnings: list[str] = field(default_factory=list)

    @property
    def combined_text(self) -> str:
        if self.chunks:
            return "\n\n".join(chunk.text for chunk in self.chunks)
        return self.content_text


@dataclass
class QuizGenerationRequest:
    course_id: uuid.UUID
    content_node_id: uuid.UUID | None = None
    scope: QuizScope = "course"
    topic: str | None = None
    mode: str | None = None
    difficulty: str | None = None
    count: int | None = None
    source: QuizSource = "extracted"
    archive_existing: bool = True
    max_questions: int | None = None


@dataclass
class QuizNodeFailure:
    title: str
    reason: str
    node_id: str | None = None
    discarded_count: int = 0
    errors: list[str] = field(default_factory=list)

    def to_dict(self) -> dict[str, Any]:
        return {
            "node_id": self.node_id,
            "title": self.title,
            "reason": self.reason,
            "discarded_count": self.discarded_count,
            "errors": self.errors,
        }


@dataclass
class QuizGenerationOutcome:
    problems: list[PracticeProblem] = field(default_factory=list)
    validated_count: int = 0
    repaired_count: int = 0
    discarded_count: int = 0
    warnings: list[str] = field(default_factory=list)
    node_failures: list[QuizNodeFailure] = field(default_factory=list)

    def extend(self, other: QuizGenerationOutcome) -> None:
        self.problems.extend(other.problems)
        self.validated_count += other.validated_count
        self.repaired_count += other.repaired_count
        self.discarded_count += other.discarded_count
        self.warnings.extend(other.warnings)
        self.node_failures.extend(other.node_failures)


# Backward-compatible aliases
QuizExtractionOutcome = QuizGenerationOutcome
