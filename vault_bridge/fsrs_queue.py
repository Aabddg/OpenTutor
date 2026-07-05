"""FSRS review queue backed by vault/.learning/cards/."""

from __future__ import annotations

import json
import sys
from dataclasses import asdict, dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

# Reuse OpenTutor FSRS when API is on path
_FSRS_AVAILABLE = False
try:
    api_root = Path(__file__).resolve().parents[1] / "app" / "apps" / "api"
    if str(api_root) not in sys.path:
        sys.path.insert(0, str(api_root))
    from services.spaced_repetition.fsrs import FSRSCard, review_card  # type: ignore

    _FSRS_AVAILABLE = True
except ImportError:
    FSRSCard = None  # type: ignore
    review_card = None  # type: ignore


@dataclass
class ReviewCard:
    id: str
    topic_id: str
    concept_id: str
    front: str
    back: str
    due: str | None = None
    stability: float = 0.0
    difficulty: float = 5.0


class FSRSQueue:
    def __init__(self, learning_dir: Path) -> None:
        self.cards_dir = learning_dir / "cards"
        self.cards_dir.mkdir(parents=True, exist_ok=True)
        self.queue_file = self.cards_dir / "queue.json"

    def _load(self) -> list[dict[str, Any]]:
        if not self.queue_file.is_file():
            return []
        return json.loads(self.queue_file.read_text(encoding="utf-8")).get("cards", [])

    def _save(self, cards: list[dict[str, Any]]) -> None:
        self.queue_file.write_text(
            json.dumps({"cards": cards, "updated_at": datetime.now(timezone.utc).isoformat()}, ensure_ascii=False, indent=2),
            encoding="utf-8",
        )

    def add_card(self, card: ReviewCard) -> None:
        cards = self._load()
        cards.append(asdict(card))
        self._save(cards)

    def due_cards(self, *, now: datetime | None = None) -> list[dict[str, Any]]:
        now = now or datetime.now(timezone.utc)
        cards = self._load()
        due: list[dict[str, Any]] = []
        for card in cards:
            due_str = card.get("due")
            if not due_str:
                due.append(card)
                continue
            try:
                due_dt = datetime.fromisoformat(due_str.replace("Z", "+00:00"))
                if due_dt <= now:
                    due.append(card)
            except ValueError:
                due.append(card)
        return due

    def review(self, card_id: str, rating: int) -> dict[str, Any] | None:
        """rating 1-4 (Again/Hard/Good/Easy). Updates due date via FSRS if available."""
        cards = self._load()
        for i, card in enumerate(cards):
            if card.get("id") != card_id:
                continue
            if _FSRS_AVAILABLE and review_card and FSRSCard:
                fsrs = FSRSCard(
                    difficulty=card.get("difficulty", 5.0),
                    stability=card.get("stability", 0.0),
                    due=datetime.fromisoformat(card["due"].replace("Z", "+00:00")) if card.get("due") else None,
                )
                updated, _log = review_card(fsrs, rating)
                card["difficulty"] = updated.difficulty
                card["stability"] = updated.stability
                card["due"] = updated.due.isoformat() if updated.due else None
            else:
                # Simple fallback: Good +3 days, Hard +1, Again +0.5
                days = {1: 0.5, 2: 1, 3: 3, 4: 7}.get(rating, 3)
                from datetime import timedelta

                card["due"] = (datetime.now(timezone.utc) + timedelta(days=days)).isoformat()
            cards[i] = card
            self._save(cards)
            return card
        return None
