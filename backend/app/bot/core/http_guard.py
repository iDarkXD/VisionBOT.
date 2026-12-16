"""HTTP session proxy enforcing single-attempt POST creations in discord.py."""

from __future__ import annotations

import contextlib
from collections.abc import Iterator
from contextvars import ContextVar
from typing import Any

import aiohttp
import discord

_SINGLE_ATTEMPT_CREATION_ACTIVE: ContextVar[bool] = ContextVar(
    "visionbot_single_attempt_creation",
    default=False,
)

_HTTP_SESSION_ATTRS: tuple[str, ...] = ("_HTTPClient__session", "_session", "session")


class UncertainCreationTransportError(RuntimeError):
    """Wraps transport OSErrors during POST creations so discord.py cannot auto-retry them."""

    def __init__(self, original: BaseException) -> None:
        super().__init__(str(original))
        self.original = original


class _SingleAttemptRequestCM:
    """Async context manager that aborts discord.py retries on uncertain POST creation outcomes."""

    def __init__(self, inner_cm: Any, method: str) -> None:
        self._inner_cm = inner_cm
        self._method = method.upper()

    async def __aenter__(self) -> Any:
        if not _SINGLE_ATTEMPT_CREATION_ACTIVE.get() or self._method != "POST":
            return await self._inner_cm.__aenter__()

        try:
            response = await self._inner_cm.__aenter__()
        except OSError as exc:
            raise UncertainCreationTransportError(exc) from exc

        status = getattr(response, "status", None)
        if isinstance(status, int) and status >= 500:
            data: Any = ""
            text_fn = getattr(response, "text", None)
            if callable(text_fn):
                try:
                    data = await text_fn()
                except (aiohttp.ClientError, OSError, UnicodeDecodeError, TypeError):
                    data = ""
            await self._inner_cm.__aexit__(None, None, None)
            raise discord.DiscordServerError(response, data)
        return response

    async def __aexit__(self, exc_type: Any, exc: Any, tb: Any) -> Any:
        result = await self._inner_cm.__aexit__(exc_type, exc, tb)
        if (
            _SINGLE_ATTEMPT_CREATION_ACTIVE.get()
            and self._method == "POST"
            and exc is not None
            and isinstance(exc, OSError)
        ):
            raise UncertainCreationTransportError(exc) from exc
        return result


class _SingleAttemptSessionProxy:
    """Transparent aiohttp.ClientSession proxy enforcing single-attempt POST creations."""

    def __init__(self, session: Any) -> None:
        object.__setattr__(self, "_session", session)

    def request(self, *args: Any, **kwargs: Any) -> Any:
        session = object.__getattribute__(self, "_session")
        inner_cm = session.request(*args, **kwargs)
        method = args[0] if args else kwargs.get("method", "")
        if not isinstance(method, str):
            return inner_cm
        return _SingleAttemptRequestCM(inner_cm, method)

    def __getattr__(self, name: str) -> Any:
        return getattr(object.__getattribute__(self, "_session"), name)

    def __setattr__(self, name: str, value: Any) -> None:
        setattr(object.__getattribute__(self, "_session"), name, value)


def ensure_single_attempt_http_guard(guild: discord.Guild) -> None:
    """Install the transparent single-attempt proxy on discord.py's HTTPClient session."""
    state = getattr(guild, "_state", None)
    http = getattr(state, "http", None)
    if http is None:
        return
    for attr in _HTTP_SESSION_ATTRS:
        session = getattr(http, attr, None)
        if session is None:
            continue
        if isinstance(session, _SingleAttemptSessionProxy):
            return
        if callable(getattr(session, "request", None)):
            setattr(http, attr, _SingleAttemptSessionProxy(session))
            return


@contextlib.contextmanager
def single_attempt_creation(guild: discord.Guild) -> Iterator[None]:
    """Disable discord.py 5xx/OSError auto-retries for the enclosed POST creation call."""
    ensure_single_attempt_http_guard(guild)
    token = _SINGLE_ATTEMPT_CREATION_ACTIVE.set(True)
    try:
        yield
    finally:
        _SINGLE_ATTEMPT_CREATION_ACTIVE.reset(token)
