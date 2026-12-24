"""The shapes of the new game's client, read from its TypeScript (`src/services/api.ts`, and the
answers named in place in `game.ts` and its parts, `game/*.ts`), and the check of the server's JSON
against them (test_next_game_contract.py)."""

import re
from collections.abc import Iterator
from dataclasses import dataclass, replace
from pathlib import Path
from typing import Any

GAME = Path(__file__).parents[2] / "prototypes" / "minigames-next"
API_TS = GAME / "src" / "services" / "api.ts"
GAME_TS = GAME / "src" / "services" / "game.ts"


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


# ---- the optional fields: the page and the server ship from one commit ----
# api.ts marks these `?` "for older servers", but this server always sends them (with null or an
# empty value when there is nothing to say), and the page is wrong without some of them: no
# `wallet`, and bought stars look as if they could be taken out. `Type.field`, through the objects
# written in place.
ALWAYS = frozenset(
    """
    ServerPrize.coupon ServerPrize.chance ServerSector.coupon ServerSector.chance
    TelegramOnly.support_url
    ServerState.games.free_resets_in ServerState.tries.price_stars ServerState.wallet
    ServerState.spin_price ServerState.topup.min ServerState.topup.max ServerState.admin
    ServerState.lang ServerState.name ServerState.wins_feed ServerState.withdraw
    ServerState.gifts ServerState.settled ServerState.reports ServerState.events
    ServerWithdraw.need_deposit ServerWithdraw.wager_left ServerWithdraw.pending
    RoomSpin.withdraw RoomSpin.opened_now
    ServerOffer.scope ServerOffer.options.hot ServerOffer.videos_url
    Play.coupon Play.price_stars Play.params Play.gifts_spent Play.cards.peek
    Play.streak_gift Play.streak_days Play.keys
    ChestAnswer.rest Sale.taken Bill.url
    ServerReels.gears_next ServerReels.last PlayReels.gears.next
    """.split()
)
SOMETIMES = frozenset(
    {
        "ServerState.telegram_only",  # only in a browser on the site (webapp/site_gate.py)
        "ServerState.reels",  # «Барабаны»: only a server that has them (api.py)
        "ServerState.reels_waits",  # the same
        "ServerState.reels_preview",  # the same
        "ServerOffer.options",  # only a discount won in a game (game_discount_offer.py)
        "ServerOffer.pack",  # only the newbie's discount (newbie_offer.py)
        "Play.sale",  # only a discount's chests while they are offered (sale.py)
        "Play.held",  # only while the videos wait for the player's choice (hold.py)
        "Play.cards",  # only a held deck
        "Play.chests",  # only one held video, given as three chests (chests.py)
        "Play.params.segment",  # only the wheel (roll.py)
        "Play.params.reveal",  # only «Сапёр» (sapper.py)
        "Play.params.bomb",  # the same
        "Play.reels",  # only a spin of «Барабаны» (reels/view.py)
        "Play.withdraw",  # only such a spin that won stars (api_reels.py)
        "Play.opened_now",  # the same
        "Chests.peeks",  # only while the owner's «Предпоказ видео» is on (peek.py)
        "ChestAnswer.offer",  # not after «rest» and «skip» (api_room.py)
        "Sale.count",  # only with the play, not in the answers to the player's choice (sale.py)
        "Sale.peeks",  # the same
        "Sale.stars_balance",  # the other way round: only in those answers
        "Sale.tries",  # only after a purchase paid with tries («Барабаны»)
        "Bill.id",  # not when a promo code took the whole price off (api_pay.py)
        "HistoryItem.gift",  # only a gift of the streak (history.py)
        "ServerStreakGift.left",  # only a coupon burns (streak.py)
    }
)


def optional_places(shape: Type, place: str) -> Iterator[str]:
    """`Type.field` of every field marked `?` in `shape`."""
    for member in shape.members:
        if member.optional:
            yield f"{place}.{member.name}"
        yield from optional_places(member.type, f"{place}.{member.name}")
    for item in shape.items:
        yield from optional_places(item, place)


def _strict(shape: Type, place: str) -> Type:
    """`shape` with the fields of ALWAYS required."""
    members = tuple(
        Member(
            m.name,
            m.optional and f"{place}.{m.name}" not in ALWAYS,
            _strict(m.type, f"{place}.{m.name}"),
        )
        for m in shape.members
    )
    return replace(shape, members=members, items=tuple(_strict(i, place) for i in shape.items))


def _fits(value: Any, shape: Type, name: str) -> None:
    found = shapes(API_TS.read_text(encoding="utf-8"))
    known = {key: _strict(one, key) for key, one in found.items()}
    problems = mismatches(value, shape, name, known)
    assert not problems, "the client does not fit the server:\n" + "\n".join(problems)


def check(value: Any, name: str) -> None:
    """`value` fits the interface `name` of api.ts."""
    _fits(value, Type("name", name=name), name)


def check_answer(value: Any, path: str) -> None:
    """`value` fits what game.ts says `path` answers: the T of its `call<T>("/api/…")`."""
    game = [GAME_TS, *sorted(GAME_TS.with_suffix("").glob("*.ts"))]
    asked = re.search(
        rf'\b(?:call|once|paid)<((?:(?!>\().)+)>\("{re.escape(path)}"',
        "\n".join(part.read_text(encoding="utf-8") for part in game),
    )
    assert asked, f"game.ts asks for no {path}"
    _fits(value, Parser(asked.group(1)).union(), path)


# ---- the mocks of the page's tests (tests/bot/tg.ts) ----
MOCKED = GAME / "tests" / "bot" / "server-shape.json"


def kinds(value: Any, path: str) -> dict[str, str]:
    """Every field of `value` by its path with its JSON kind; the items of a list share one path
    (kinds that differ are joined). tests/bot/contract.spec.ts does the same with the mocks."""
    found: dict[str, set[str]] = {}

    def visit(one: Any, at: str) -> None:
        kind = "object" if isinstance(one, dict) else "array" if isinstance(one, list) else ""
        kind = kind or next(
            k for k in ("null", "boolean", "number", "string") if PRIMITIVES[k](one)
        )
        found.setdefault(at, set()).add(kind)
        if isinstance(one, dict):
            for key, inner in one.items():
                visit(inner, f"{at}.{key}")
        elif isinstance(one, list):
            for inner in one:
                visit(inner, f"{at}[]")

    visit(value, path)
    return {at: "|".join(sorted(names)) for at, names in sorted(found.items())}
