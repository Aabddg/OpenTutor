"""Canonical path resolution for the OpenTutor app and personal-learning monorepo."""

from __future__ import annotations

import os
from pathlib import Path

_API_DIR = Path(__file__).resolve().parent
_APP_ROOT = _API_DIR.parents[1]
_PERSONAL_LEARNING_ROOT = _APP_ROOT.parent


def app_root() -> Path:
    return _APP_ROOT


def resolve_env_file() -> Path:
    configured = os.environ.get("LOCAL_ENV_FILE", "").strip()
    if configured:
        return Path(configured).expanduser().resolve()
    return _APP_ROOT / ".env"


def resolve_personal_learning_root() -> Path:
    configured = os.environ.get("PERSONAL_LEARNING_ROOT", "").strip()
    if configured:
        return Path(configured).expanduser().resolve()
    docker_root = Path("/personal-learning")
    if docker_root.is_dir() and (docker_root / "learning_engine").is_dir():
        return docker_root
    if (_PERSONAL_LEARNING_ROOT / "learning_engine").is_dir():
        return _PERSONAL_LEARNING_ROOT
    return _PERSONAL_LEARNING_ROOT


def resolve_sqlite_path(database_url: str) -> str:
    """Turn relative SQLite paths into absolute paths under app/ (cwd-independent)."""
    if not database_url.startswith("sqlite"):
        return database_url
    for prefix in ("sqlite+aiosqlite:///", "sqlite:///"):
        if not database_url.startswith(prefix):
            continue
        sqlite_path = database_url[len(prefix) :]
        if sqlite_path.startswith("~"):
            resolved = Path(sqlite_path).expanduser()
        elif sqlite_path.startswith(("./", ".\\")):
            resolved = (_APP_ROOT / sqlite_path).resolve()
        elif sqlite_path.startswith("/") and len(sqlite_path) > 2 and sqlite_path[2] == ":":
            resolved = Path(sqlite_path[1:]).resolve()
        elif sqlite_path.startswith("/"):
            resolved = Path(sqlite_path).resolve()
        elif len(sqlite_path) > 1 and sqlite_path[1] == ":":
            resolved = Path(sqlite_path).resolve()
        else:
            resolved = (_APP_ROOT / sqlite_path).resolve()
        resolved.parent.mkdir(parents=True, exist_ok=True)
        return f"{prefix}{resolved.as_posix()}"
    return database_url
