"""Sentry's envelope (https://develop.sentry.dev/sdk/foundations/transport/envelopes/) and DSN, as the tunnel
(webapp/tunnel.py) reads and writes them: a JSON header line, then items, each a JSON header line and its payload
(`length` bytes, or up to the next newline when the header gives no length)."""

import json
from dataclasses import dataclass
from typing import Any
from urllib.parse import urlsplit


@dataclass(frozen=True)
class Dsn:
    scheme: str
    host: str
    key: str
    project: str

    @classmethod
    def parse(cls, raw: str) -> "Dsn | None":
        try:
            url = urlsplit(raw.strip())
            port = url.port
        except ValueError:
            return None
        project = url.path.rstrip("/").rsplit("/", 1)[-1]
        if url.scheme not in ("http", "https") or not url.hostname or not url.username:
            return None
        if not project.isdigit():
            return None
        host = url.hostname + (f":{port}" if port else "")
        return cls(url.scheme, host, url.username, project)

    @property
    def text(self) -> str:
        return f"{self.scheme}://{self.key}@{self.host}/{self.project}"

    @property
    def envelope_url(self) -> str:
        return f"{self.scheme}://{self.host}/api/{self.project}/envelope/"


class BadEnvelope(ValueError):
    pass


Item = tuple[dict[str, Any], bytes]


def json_object(raw: bytes) -> dict[str, Any]:
    try:
        value = json.loads(raw)
    except (ValueError, UnicodeDecodeError, RecursionError) as error:  # RecursionError: "[[[[…"
        raise BadEnvelope("not JSON") from error
    if not isinstance(value, dict):
        raise BadEnvelope("not a JSON object")
    return value


def _payload(body: bytes, at: int, length: object) -> tuple[bytes, int]:
    """An item's payload from `at` and where the next item starts: `length` bytes, or up to the newline."""
    if length is None:
        end = body.find(b"\n", at)
        end = len(body) if end < 0 else end
        return body[at:end], end + 1
    if not isinstance(length, int) or isinstance(length, bool) or not 0 <= length <= len(body) - at:
        raise BadEnvelope("a wrong item length")
    end = at + length
    return body[at:end], end + 1 if body[end : end + 1] == b"\n" else end


def parse(body: bytes) -> tuple[dict[str, Any], list[Item]]:
    """The envelope's header and its items (header, payload), as the spec lays them out."""
    end = body.find(b"\n")
    header = json_object(body if end < 0 else body[:end])
    items: list[Item] = []
    at = len(body) if end < 0 else end + 1
    while at < len(body):
        end = body.find(b"\n", at)
        if end < 0:
            raise BadEnvelope("an item header without its payload")
        item = json_object(body[at:end])
        payload, at = _payload(body, end + 1, item.get("length"))
        items.append((item, payload))
    return header, items


def serialize(header: dict[str, Any], items: list[Item]) -> bytes:
    parts = [json.dumps(header, separators=(",", ":")).encode()]
    for item, payload in items:
        parts.append(json.dumps({**item, "length": len(payload)}, separators=(",", ":")).encode())
        parts.append(payload)
    return b"\n".join(parts) + b"\n"
