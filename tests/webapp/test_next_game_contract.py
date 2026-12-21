"""The new game's client (prototypes/minigames-next) reads the server's JSON through the shapes in
its `src/services/api.ts`. This test builds the real answers of /api/state, /api/play (a wheel
play with the deck, a won discount), /api/plays/last, /api/room/spin and /api/wallet/history, reads those shapes
from the TypeScript file and checks that every field the client counts on (not marked `?`) is in
the answer, with a JSON type the TypeScript type allows. A field renamed on either side fails
here, naming it."""

import re
from dataclasses import dataclass
from datetime import timedelta
from pathlib import Path
from typing import Any

import pytest
from aiohttp.test_utils import TestClient
from sqlalchemy import update
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.shop import User
from shop_bot.services.games import room
from shop_bot.services.lifetime import utc_now
from tests.webapp.conftest import PLAYER, auth, open_game
from tests.webapp.deck_helpers import give, play
from tests.webapp.test_game_discount_api import _game as discount_game
from tests.webapp.test_game_discount_api import _play as play_discount

pytestmark = pytest.mark.usefixtures("new_game_on")

API_TS = Path(__file__).parents[2] / "prototypes" / "minigames-next" / "src" / "services" / "api.ts"
# eight kinds of prizes: the wheel the client draws has eight sectors
PRIZES = ((1, 30), (2, 20), (3, 15), (4, 10), (5, 8), (6, 6), (7, 4), (8, 2))


# ---- the TypeScript shapes: a tiny parser for the interfaces of api.ts ----
@dataclass(frozen=True)
class Member:
    name: str
    optional: bool
    type: "Type"


@dataclass(frozen=True)
class Type:
    """`kind`: "name" (number, string, boolean, null, unknown or an interface), "object", "array"
    (of `items[0]`), "union" (of `items`) or "literal" (a quoted string)."""

    kind: str
    name: str = ""
    items: tuple["Type", ...] = ()
    members: tuple[Member, ...] = ()


TOKEN = re.compile(r'"[^"]*"|\w+|[{}\[\]|;,?:<>()]')


class Parser:
    def __init__(self, text: str) -> None:
        self.tokens = TOKEN.findall(text)
        self.at = 0

    def peek(self) -> str:
        return self.tokens[self.at] if self.at < len(self.tokens) else ""

    def take(self, expected: str | None = None) -> str:
        token = self.peek()
        if expected is not None and token != expected:
            raise ValueError(f"api.ts: expected {expected!r}, got {token!r}")
        self.at += 1
        return token

    def union(self) -> Type:
        options = [self.postfix()]
        while self.peek() == "|":
            self.take()
            options.append(self.postfix())
        return options[0] if len(options) == 1 else Type("union", items=tuple(options))

    def postfix(self) -> Type:
        found = self.primary()
        while self.peek() == "[":
            self.take("[")
            self.take("]")
            found = Type("array", items=(found,))
        return found

    def primary(self) -> Type:
        word = self.take()
        if word == "{":
            return Type("object", members=self.members())
        if word.startswith('"'):
            return Type("literal", name=word.strip('"'))
        return Type("name", name=word)

    def members(self) -> tuple[Member, ...]:
        """The members up to and including the closing brace."""
        out = []
        while self.peek() != "}":
            name = self.take()
            optional = self.peek() == "?"
            if optional:
                self.take()
            self.take(":")
            out.append(Member(name, optional, self.union()))
            if self.peek() in (";", ","):
                self.take()
        self.take("}")
        return tuple(out)


COMMENT = re.compile(r"/\*.*?\*/|//[^\n]*", re.DOTALL)
ALIAS = re.compile(r"export type (\w+) = ([^;]+);")
INTERFACE = re.compile(r"export interface (\w+)(?:\s+extends\s+Omit<(\w+),\s*\"(\w+)\">)?\s*\{")


def shapes(source: str) -> dict[str, Type]:
    """Every `export interface` of the file as an object type (`extends Omit<Base, "x">` included),
    and every `export type X = "a" | "b"` as the union it names."""
    found: dict[str, Type] = {}
    source = COMMENT.sub("", source)
    for alias in ALIAS.finditer(source):
        found[alias.group(1)] = Parser(alias.group(2)).union()
    for match in INTERFACE.finditer(source):
        parser = Parser(source[match.end() :])
        own = parser.members()
        base, omitted = match.group(2), match.group(3)
        inherited = tuple(m for m in found[base].members if m.name != omitted) if base else ()
        found[match.group(1)] = Type("object", members=inherited + own)
    return found


# ---- the check of a JSON value against a shape ----
PRIMITIVES = {
    "number": lambda v: isinstance(v, int | float) and not isinstance(v, bool),
    "string": lambda v: isinstance(v, str),
    "boolean": lambda v: isinstance(v, bool),
    "null": lambda v: v is None,
    "unknown": lambda _v: True,
}


def mismatches(value: Any, shape: Type, path: str, known: dict[str, Type]) -> list[str]:
    """What in `value` does not fit `shape`: one line per problem, with the field's path."""
    if shape.kind == "name" and shape.name in known:
        return mismatches(value, known[shape.name], path, known)
    if shape.kind == "name":
        ok = PRIMITIVES[shape.name](value)
        return [] if ok else [f"{path}: expected {shape.name}, got {value!r}"]
    if shape.kind == "literal":
        return [] if value == shape.name else [f"{path}: expected {shape.name!r}, got {value!r}"]
    if shape.kind == "union":
        tries = [mismatches(value, option, path, known) for option in shape.items]
        return [] if any(not t for t in tries) else [f"{path}: fits no option of a union"]
    if shape.kind == "array":
        return _list_mismatches(value, shape.items[0], path, known)
    return _object_mismatches(value, shape.members, path, known)


def _list_mismatches(value: Any, item: Type, path: str, known: dict[str, Type]) -> list[str]:
    if not isinstance(value, list):
        return [f"{path}: expected a list, got {value!r}"]
    return [p for i, v in enumerate(value) for p in mismatches(v, item, f"{path}[{i}]", known)]


def _object_mismatches(
    value: Any, members: tuple[Member, ...], path: str, known: dict[str, Type]
) -> list[str]:
    if not isinstance(value, dict):
        return [f"{path}: expected an object, got {value!r}"]
    problems = []
    for member in members:
        if member.name in value:
            problems += mismatches(value[member.name], member.type, f"{path}.{member.name}", known)
        elif not member.optional:
            problems.append(f"{path}.{member.name}: missing in the server's JSON")
    return problems


def check(value: Any, name: str) -> None:
    known = shapes(API_TS.read_text(encoding="utf-8"))
    problems = mismatches(value, known[name], name, known)
    assert not problems, "the client's api.ts does not fit the server:\n" + "\n".join(problems)


# ---- the parser itself ----
def test_the_parser_reads_the_shapes_the_client_uses() -> None:
    known = shapes(API_TS.read_text(encoding="utf-8"))
    used = {"ServerPrize", "ServerSector", "ServerState", "Play", "RoomSpin", "HistoryItem"}
    assert used <= set(known)
    sector = {m.name: m for m in known["ServerSector"].members}
    assert "id" not in sector and {"index", "prize_ids", "videos", "rarity"} <= set(sector)
    assert sector["chance"].optional and not sector["rarity"].optional
    assert mismatches({"index": 1}, known["ServerSector"], "S", known)  # the check does fail


# ---- the real answers ----
class Fixed:
    """A star wheel that always stops on its first sector (100 stars: the history gets a row)."""

    def choices(self, population: list, weights: list[int]) -> list:
        return [population[0]]


async def test_state_fits_server_state(web: TestClient, sessionmaker: async_sessionmaker) -> None:
    await open_game(sessionmaker, prizes=PRIZES, tries=2)
    await give(sessionmaker, keys=1, stars=30)
    resp = await web.get("/api/state", headers=auth())
    assert resp.status == 200
    body = await resp.json()
    check(body, "ServerState")
    wheel = next(g for g in body["games"] if g["kind"] == "wheel")
    assert len(wheel["tiers"][0]["sectors"]) == len(PRIZES)  # the case the client's mocks copy


@pytest.mark.parametrize(("prizes", "shown"), [(((2, 1),), "cards"), (((1, 1),), "chests")])
async def test_a_wheel_play_and_the_last_play_fit_play(
    web: TestClient, sessionmaker: async_sessionmaker, prizes: tuple, shown: str
) -> None:
    """A deck of cards, and one video as three chests (always since 2026-12-20): each prize is
    fixed, a wheel of all eight gave the chests by chance."""
    game_id, tier_id = await open_game(sessionmaker, prizes=prizes, tries=2)
    last = await web.get("/api/plays/last", headers=auth())
    assert last.status == 200 and await last.json() is None  # the client's `Play | null`
    resp = await play(web, game_id, tier_id, request_id="next-contract-01", deck=True)
    assert resp.status == 200
    body = await resp.json()
    check(body, "Play")
    assert body["held"] is True and body[shown]  # the client's optional fields too
    last = await web.get("/api/plays/last", headers=auth())
    check(await last.json(), "Play")


async def test_a_won_discount_fits_server_offer(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    """The plate on the home and the «ЛИЧНАЯ СКИДКА» sheet read the play's and the state's `offer`."""
    body = await play_discount(web, await discount_game(sessionmaker, percent=25))
    check(body, "Play")
    state = await (await web.get("/api/state", headers=auth())).json()
    check(state, "ServerState")
    offer = state["offer"]
    assert (offer["percent"], offer["scope"]) == (25, "video") and 0 < offer["left"] <= 86400


async def test_the_withdrawal_answers_fit_server_withdraw(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    await open_game(sessionmaker)
    await give(sessionmaker, keys=1, stars=600)
    opened = await web.post("/api/room/enter", headers=auth(), json={})
    assert (await opened.json())["opened_now"] is True
    check((await opened.json())["withdraw"], "ServerWithdraw")
    state = await (await web.get("/api/state", headers=auth())).json()
    check(state["withdraw"], "ServerWithdraw")
    async with sessionmaker() as session:
        from shop_bot.db.models.room import StarMove

        session.add(StarMove(user_id=PLAYER, amount=50, kind="topup", ref=1))
        session.add(StarMove(user_id=PLAYER, amount=-1200, kind="spin", ref=1))  # wagered 2×
        await session.execute(
            update(User).values(withdraw_started_at=utc_now() - timedelta(days=30))
        )
        await session.commit()
    taken = await web.post("/api/withdraw", headers=auth(), json={"request_id": "next-wd-000001"})
    body = await taken.json()
    assert taken.status == 200 and body["amount"] == 600
    check(body["withdraw"], "ServerWithdraw")


async def test_a_room_spin_and_the_history_fit_their_shapes(
    web: TestClient, sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    await open_game(sessionmaker)
    await give(sessionmaker, keys=1)
    monkeypatch.setattr(room, "_RNG", Fixed())
    resp = await web.post("/api/room/spin", headers=auth(), json={"request_id": "next-spin-0001"})
    assert resp.status == 200
    check(await resp.json(), "RoomSpin")
    history = await (await web.get("/api/wallet/history", headers=auth())).json()
    assert set(history) == {"items", "next"} and history["items"]
    for item in history["items"]:
        check(item, "HistoryItem")
