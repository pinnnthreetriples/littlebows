"""What a report of the game may say once the server has cleaned it (webapp/tunnel.py sends it on to Sentry): the
error, the browser, the page's path, the anonymous player and the served build; nothing else about the player."""

from functools import cache
from typing import Any
from urllib.parse import urlsplit

from shop_bot import sentry
from shop_bot.webapp.next_game import ENTRY, NEXT, page_files

FRAME_PATHS = ("abs_path", "filename")


@cache
def own_scripts() -> frozenset[str]:
    """The paths of the served build's scripts (webapp/next_game.py): their names are hashes, not anyone's data."""
    return frozenset(
        f"/next/{part}/{script.name}"
        for part in ("assets", "owner")
        for script in (NEXT / part).glob("*.js")
    )


@cache
def game_release() -> str | None:
    """game@<hash>: the name of the served main script tells its build (every change of the game renames it)."""
    found = ENTRY.search(page_files().html)
    name = found.group(1) if found else ""
    return (
        f"game@{name.removeprefix('main-').removesuffix('.js')}"
        if name.startswith("main-")
        else None
    )


def _frames(event: dict[str, Any]) -> list[dict[str, Any]]:
    exception = event.get("exception")
    values = exception.get("values") if isinstance(exception, dict) else None
    frames: list[dict[str, Any]] = []
    for value in values if isinstance(values, list) else []:
        trace = value.get("stacktrace") if isinstance(value, dict) else None
        found = trace.get("frames") if isinstance(trace, dict) else None
        frames += [f for f in found if isinstance(f, dict)] if isinstance(found, list) else []
    return frames


def _path(address: str) -> str:
    try:
        return urlsplit(address).path
    except ValueError:
        return ""


def _bare(address: str) -> str:
    """scheme://host/path: no query, no #fragment (Telegram's data is there); an address that is no URL, nothing."""
    try:
        url = urlsplit(address)
    except ValueError:
        return ""
    return f"{url.scheme}://{url.netloc}{url.path}" if url.scheme else url.path


def _own_scripts(event: dict[str, Any]) -> list[tuple[int, str, str]]:
    """Every frame's address cut to scheme://host/path; the paths of our own scripts, to put back after the masking
    (the host is masked like any text: Sentry finds the map by the path)."""
    kept: list[tuple[int, str, str]] = []
    for at, frame in enumerate(_frames(event)):
        frame.pop("vars", None)
        for key in FRAME_PATHS:
            if isinstance(frame.get(key), str):
                frame[key] = _bare(frame[key])
                path = _path(frame[key])
                if path in own_scripts():
                    kept.append((at, key, sentry.scrub_text(frame[key].removesuffix(path)) + path))
    return kept


def clean_event(event: dict[str, Any], user: str | None, release: str | None) -> dict[str, Any]:
    """What the page's event may say: the error, the browser, the page's path; nothing about the player."""
    for key in ("exception", "logentry"):
        if key in event and not isinstance(event[key], dict):
            del event[key]
    own = _own_scripts(event)
    request = event.pop("request", None)
    for key in ("breadcrumbs", "user", "extra", "release"):
        event.pop(key, None)
    if isinstance(request, dict):
        headers = request.get("headers")
        agent = headers.get("User-Agent") if isinstance(headers, dict) else None
        cleaned: dict[str, Any] = {"url": _bare(str(request.get("url", "")))}
        if isinstance(agent, str):
            cleaned["headers"] = {"User-Agent": agent}
        event["request"] = cleaned
    event = sentry.scrub(event)
    frames = _frames(event)
    for at, key, value in own:
        frames[at][key] = value
    if user:
        event["user"] = {"id": user}
    if release:
        event["release"] = release
    return event
