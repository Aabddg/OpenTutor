"""Tests for auto_prepare idempotency."""

import uuid

import pytest


@pytest.mark.asyncio
async def test_auto_prepare_skips_when_already_completed():
    from services.ingestion.auto_generation.orchestrator import auto_prepare

    course_id = uuid.uuid4()
    user_id = uuid.uuid4()

    class FakeResult:
        def scalar_one_or_none(self):
            return type(
                "Course",
                (),
                {"metadata_": {"auto_prepare_completed_at": "2026-01-01T00:00:00+00:00"}},
            )()

    class FakeDb:
        async def execute(self, _query):
            return FakeResult()

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

    async def db_factory():
        return FakeDb()

    result = await auto_prepare(db_factory, course_id, user_id)
    assert result["skipped"] is True
    assert result["reason"] == "already_completed"
