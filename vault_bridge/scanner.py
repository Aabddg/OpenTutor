"""Obsidian Vault bridge — read Topics/, write .learning/."""

from __future__ import annotations

import json
import re
from dataclasses import asdict, dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

HEADING_RE = re.compile(r"^#{1,3}\s+(.+)$", re.MULTILINE)


@dataclass
class VaultTopic:
    slug: str
    title: str
    note_paths: list[str]
    concept_count: int = 0


@dataclass
class VaultConcept:
    id: str
    title: str
    source_file: str
    excerpt: str


class VaultBridge:
    """Read-only on note body; writes metadata under vault/.learning/."""

    def __init__(self, vault_path: Path) -> None:
        self.vault_path = Path(vault_path)
        self.topics_dir = self.vault_path / "Topics"
        self.learning_dir = self.vault_path / ".learning"

    def ensure_layout(self) -> None:
        self.topics_dir.mkdir(parents=True, exist_ok=True)
        (self.vault_path / "00-Inbox").mkdir(exist_ok=True)
        self.learning_dir.mkdir(exist_ok=True)
        for sub in ("concepts", "sessions", "cards"):
            (self.learning_dir / sub).mkdir(exist_ok=True)

    def scan_topics(self) -> list[VaultTopic]:
        self.ensure_layout()
        topics: list[VaultTopic] = []
        if not self.topics_dir.is_dir():
            return topics
        for folder in sorted(self.topics_dir.iterdir()):
            if not folder.is_dir():
                continue
            md_files = list(folder.rglob("*.md"))
            concepts = self.extract_concepts_from_folder(folder)
            topics.append(
                VaultTopic(
                    slug=folder.name,
                    title=folder.name,
                    note_paths=[str(p.relative_to(self.vault_path)) for p in md_files],
                    concept_count=len(concepts),
                )
            )
        return topics

    def extract_concepts_from_folder(self, folder: Path) -> list[VaultConcept]:
        concepts: list[VaultConcept] = []
        for md in folder.rglob("*.md"):
            text = md.read_text(encoding="utf-8", errors="replace")
            headings = HEADING_RE.findall(text)
            if not headings:
                # whole file as one concept
                title = md.stem
                concepts.append(
                    VaultConcept(
                        id=f"{folder.name}-{md.stem}",
                        title=title,
                        source_file=str(md.relative_to(self.vault_path)),
                        excerpt=text[:500].strip(),
                    )
                )
                continue
            for i, heading in enumerate(headings):
                concepts.append(
                    VaultConcept(
                        id=f"{folder.name}-{md.stem}-{i}",
                        title=heading.strip(),
                        source_file=str(md.relative_to(self.vault_path)),
                        excerpt=text[:400].strip(),
                    )
                )
        return concepts

    def sync_topics_index(self) -> dict[str, Any]:
        topics = self.scan_topics()
        index = {
            "updated_at": datetime.now(timezone.utc).isoformat(),
            "topics": [asdict(t) for t in topics],
        }
        self.learning_dir.mkdir(exist_ok=True)
        (self.learning_dir / "topics.json").write_text(
            json.dumps(index, ensure_ascii=False, indent=2), encoding="utf-8"
        )
        return index

    def write_concepts(self, topic_slug: str, concepts: list[VaultConcept]) -> Path:
        out = self.learning_dir / "concepts" / f"{topic_slug}.json"
        out.parent.mkdir(parents=True, exist_ok=True)
        payload = {
            "topic": topic_slug,
            "concepts": [asdict(c) for c in concepts],
            "updated_at": datetime.now(timezone.utc).isoformat(),
        }
        out.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
        return out

    def index_all(self) -> dict[str, Any]:
        """Full vault scan → topics.json + per-topic concept files."""
        topics = self.scan_topics()
        for topic in topics:
            folder = self.topics_dir / topic.slug
            if folder.is_dir():
                concepts = self.extract_concepts_from_folder(folder)
                self.write_concepts(topic.slug, concepts)
        return self.sync_topics_index()

    def inspect_status(self, *, configured_source: str = "default") -> dict[str, Any]:
        """Return vault health for settings UI and API status endpoints."""
        vault_path = self.vault_path.resolve()
        path_exists = vault_path.is_dir()
        topics_dir_exists = self.topics_dir.is_dir()
        learning_dir_exists = self.learning_dir.is_dir()

        topic_count = 0
        note_count = 0
        if path_exists and topics_dir_exists:
            for folder in sorted(self.topics_dir.iterdir()):
                if not folder.is_dir():
                    continue
                topic_count += 1
                note_count += len(list(folder.rglob("*.md")))

        last_synced_at: str | None = None
        index_file = self.learning_dir / "topics.json"
        if index_file.is_file():
            try:
                payload = json.loads(index_file.read_text(encoding="utf-8"))
                last_synced_at = payload.get("updated_at")
            except (json.JSONDecodeError, OSError):
                last_synced_at = None

        if not path_exists:
            status = "path_missing"
        elif topic_count == 0:
            status = "empty"
        elif last_synced_at is None:
            status = "needs_sync"
        else:
            status = "ready"

        return {
            "status": status,
            "vault_path": str(vault_path),
            "path_exists": path_exists,
            "topics_dir_exists": topics_dir_exists,
            "topic_count": topic_count,
            "note_count": note_count,
            "last_synced_at": last_synced_at,
            "learning_dir_exists": learning_dir_exists,
            "configured_source": configured_source,
        }
