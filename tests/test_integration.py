"""Tests for learning_engine and vault_bridge."""

from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from learning_engine import LearningEngine  # noqa: E402
from vault_bridge import VaultBridge, FSRSQueue, ReviewCard  # noqa: E402


def test_vault_index():
    bridge = VaultBridge(ROOT / "vault")
    result = bridge.index_all()
    assert len(result["topics"]) >= 3


def test_vault_inspect_status_ready():
    bridge = VaultBridge(ROOT / "vault")
    bridge.index_all()
    status = bridge.inspect_status(configured_source="default")
    assert status["status"] == "ready"
    assert status["topic_count"] >= 3


def test_learning_engine_topic():
    store = ROOT / "vault" / ".learning" / "test-engine-state.json"
    engine = LearningEngine(store_path=store)
    topic = engine.create_topic("pytest-topic", concept_titles=["c1"])
    assert topic.current_step.value == "teach"
    tasks = engine.generate_daily_tasks()
    assert isinstance(tasks, list)


def test_fsrs_queue():
    queue = FSRSQueue(ROOT / "vault" / ".learning")
    queue.add_card(ReviewCard(id="t1", topic_id="t", concept_id="c1", front="Q", back="A"))
    assert len(queue.due_cards()) >= 1
