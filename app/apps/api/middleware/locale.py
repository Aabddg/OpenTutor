"""Capture UI locale from request headers for LLM output language."""

from __future__ import annotations

from fastapi import Request
from starlette.middleware.base import BaseHTTPMiddleware

from services.localization.output_language import normalize_locale
from services.localization.request_locale import (
    reset_request_ui_locale,
    set_request_ui_locale,
)


def _parse_accept_language(header: str | None) -> str | None:
    if not header:
        return None
    for part in header.split(","):
        token = part.strip().split(";")[0].strip()
        if token:
            return normalize_locale(token)
    return None


class LocaleMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next):
        locale = request.headers.get("X-UI-Locale") or _parse_accept_language(
            request.headers.get("Accept-Language")
        )
        token = set_request_ui_locale(locale)
        try:
            return await call_next(request)
        finally:
            reset_request_ui_locale(token)
