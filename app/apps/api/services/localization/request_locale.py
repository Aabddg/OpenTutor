"""Request-scoped UI locale from HTTP headers."""

from __future__ import annotations

from contextvars import ContextVar, Token

_ui_locale: ContextVar[str | None] = ContextVar("ui_locale", default=None)


def get_request_ui_locale() -> str | None:
    return _ui_locale.get()


def set_request_ui_locale(locale: str | None) -> Token:
    return _ui_locale.set(locale)


def reset_request_ui_locale(token: Token) -> None:
    _ui_locale.reset(token)
