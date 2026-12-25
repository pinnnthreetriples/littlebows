"""The feed of the latest wins the new game runs along its top: real wins of real players, one
list for everybody.

Each entry is `{"who", "kind", "n"}`: `who` is the first LETTER of the player's name and «***» (""
when the name has no letter or is a site guest's: the page writes «Игрок» in the player's
language), `kind` is "videos", "tries", "discount" (n percent), "stars" (won in the secret room
or in «Барабаны») or "keys" (got for videos sold from a deck), `n` how many. Nothing else is given:
no id, no username, no time. The wins of the last WINDOW, newest first, at most FEED_SIZE; fewer than
MIN_WINS of them are not shown at all (an empty list), so a quiet shop never looks empty. The
feed is the same for all players, so it is built at most once per CACHE_TTL for the process.
Sources: the plays of every game (their prizes and the keys of a sold deck) and the spins of
the room and of «Барабаны»; every one is read through an index on its date with a LIMIT."""

from dataclasses import dataclass
from datetime import datetime, timedelta

from shop_bot.repos.uow import Uow
from shop_bot.services.games.shapes.state import ServerWin
from shop_bot.services.identity import GUEST_NAME
from shop_bot.services.lifetime import utc_now

FEED_SIZE = 20
WINDOW = timedelta(days=3)
MIN_WINS = 5
CACHE_TTL = timedelta(seconds=60)


@dataclass
class _Cache:
    built: datetime | None = None  # UTC
    feed: list[ServerWin] | None = None


_cache = _Cache()


def reset() -> None:
    """Forgets the built feed (a test starts with none)."""
    _cache.built = _cache.feed = None


def who_of(first_name: str) -> str:
    """The first letter of the name in capitals and «***»; "" when it has no letter."""
    if first_name != GUEST_NAME:
        for char in first_name:
            if char.isalpha():
                return f"{char.upper()}***"
    return ""


async def _build(uow: Uow, since: datetime) -> list[ServerWin]:
    # (created_at, order, entry): the order puts the entries of one moment in a stable order.
    found: list[tuple[datetime, int, ServerWin]] = []
    for name, videos, tries, discount, keys, play_id, at in await uow.games.winners_since(
        since, FEED_SIZE
    ):
        who = who_of(name)
        for kind, n in (
            ("videos", videos),
            ("tries", tries),
            ("discount", discount),
            ("keys", keys),
        ):
            if n > 0:
                found.append((at, play_id, {"who": who, "kind": kind, "n": n}))
    for name, stars, spin_id, at in await uow.wallet.spin_wins_since(since, FEED_SIZE):
        found.append((at, spin_id, {"who": who_of(name), "kind": "stars", "n": stars}))
    for name, stars, play_id, at in await uow.reels.spins.star_wins_since(since, FEED_SIZE):
        found.append((at, play_id, {"who": who_of(name), "kind": "stars", "n": stars}))
    found.sort(key=lambda row: (row[0], row[1]), reverse=True)
    feed = [entry for _, _, entry in found[:FEED_SIZE]]
    return feed if len(feed) >= MIN_WINS else []


async def wins_feed(uow: Uow, now: datetime | None = None) -> list[ServerWin]:
    """The feed (`now` is UTC): the built one while it is younger than CACHE_TTL."""
    now = now or utc_now()
    if _cache.feed is not None and _cache.built is not None:
        if timedelta(0) <= now - _cache.built < CACHE_TTL:
            return _cache.feed
    feed = await _build(uow, now - WINDOW)
    _cache.built, _cache.feed = now, feed
    return feed
