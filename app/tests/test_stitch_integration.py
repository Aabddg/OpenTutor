"""Stitch integration tests (learning_engine + vault_bridge)."""

from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[2]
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
    assert status["path_exists"] is True
    assert status["last_synced_at"] is not None


def test_vault_inspect_status_path_missing(tmp_path):
    missing = tmp_path / "no-such-vault"
    bridge = VaultBridge(missing)
    status = bridge.inspect_status()
    assert status["status"] == "path_missing"
    assert status["path_exists"] is False


def test_vault_inspect_status_needs_sync(tmp_path):
    vault = tmp_path / "vault"
    topic_dir = vault / "Topics" / "demo-topic"
    topic_dir.mkdir(parents=True)
    (topic_dir / "note.md").write_text("# Hello", encoding="utf-8")
    bridge = VaultBridge(vault)
    status = bridge.inspect_status()
    assert status["status"] == "needs_sync"
    assert status["topic_count"] == 1
    assert status["note_count"] == 1


def test_learning_engine_topic():
    store = ROOT / "vault" / ".learning" / "test-engine-state-ci.json"
    engine = LearningEngine(store_path=store)
    topic = engine.create_topic("pytest-topic-ci", concept_titles=["c1"])
    assert topic.current_step.value == "teach"
    tasks = engine.generate_daily_tasks()
    assert isinstance(tasks, list)


def test_fsrs_queue():
    queue = FSRSQueue(ROOT / "vault" / ".learning")
    queue.add_card(ReviewCard(id="t-ci", topic_id="t", concept_id="c1", front="Q", back="A"))
    assert len(queue.due_cards()) >= 1


def test_vault_status_endpoint():
    import asyncio

    api_root = Path(__file__).resolve().parents[1] / "apps" / "api"
    if str(api_root) not in sys.path:
        sys.path.insert(0, str(api_root))
    from routers.learning_engine import vault_status  # noqa: E402

    result = asyncio.run(vault_status())
    assert "vault_path" in result
    assert result["status"] in ("ready", "needs_sync", "empty", "path_missing")
    assert "obsidian_uri" in result
