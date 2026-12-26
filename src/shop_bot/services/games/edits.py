"""The edits of a game's settings as its plays met them (record.py): when, what exactly changed (the
difference of the two snapshots) and the plays before and after. No editor tells of them: an edit
nobody played under leaves nothing to compare. The owner often saves several times in a row, so the
changes less than TOGETHER apart are one edit; one put back within that time is none."""

from collections.abc import Iterable, Sequence
from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import Any

from shop_bot.repos.play_stats import Switch
from shop_bot.repos.span import Span
from shop_bot.services.games.play_report import Gives

TOGETHER = timedelta(hours=1)
WINDOW = timedelta(days=30)  # the edits shown, and how far the plays before the first one go


@dataclass(frozen=True)
class Edit:
    """The settings `before` were drawn by from `since` till `first`, `after` from `last` till
    `until`: the last play by the ones and the first by the others may be some time apart."""

    before: int
    after: int
    since: datetime
    first: datetime
    last: datetime
    until: datetime


def edits(switches: Sequence[Switch], since: datetime, now: datetime) -> list[Edit]:
    """The edits, the latest first. `switches`: every change since then, the latest first."""
    together: list[list[Switch]] = []
    for switch in reversed(switches):
        if together and switch.at - together[-1][-1].at < TOGETHER:
            together[-1].append(switch)
        else:
            together.append([switch])
    kept = [found for found in together if found[0].before != found[-1].after]
    starts = [since, *(found[-1].at for found in kept)]
    ends = [*(found[0].at for found in kept[1:]), now]
    return [
        Edit(found[0].before, found[-1].after, start, found[0].at, found[-1].at, end)
        for found, start, end in reversed(list(zip(kept, starts, ends, strict=False)))
    ]


def spans(edit: Edit, without: frozenset[int]) -> tuple[Span, Span]:
    """The time before the edit and after it. The first play by the new settings is after it; one
    more second, as plays of the same second are told apart by their settings alone."""
    second = timedelta(seconds=1)
    return (
        Span(edit.since, edit.first + second, without),
        Span(edit.last, edit.until + second, without),
    )


@dataclass(frozen=True)
class Weight:
    """A weight and the chance it makes among the others."""

    weight: int
    chance: float


@dataclass(frozen=True)
class Change:
    """What an edit changed. `what`: a setting's key, «key_stars», «prize» or «paid» (the weight of
    the prize `of` for free and won tries, for bought ones) or «sector» (the sector of `of` stars).
    None on a side: it was not there."""

    what: str
    was: Any
    now: Any
    of: Gives | int | None = None


def _weights(rows: Iterable[tuple[Any, Any, int]]) -> dict[Any, tuple[Any, Weight]]:
    """{the row's id: (what it gives, its weight)} of (id, what it gives, weight)."""
    listed = [(key, gives, max(weight, 0)) for key, gives, weight in rows]
    whole = sum(weight for *_, weight in listed)
    return {
        key: (gives, Weight(weight, weight / whole if whole else 0.0))
        for key, gives, weight in listed
    }


def _moved(what: str, was: dict, now: dict) -> list[Change]:
    """The rows whose weight is not the same; one that gives another thing now is another row."""
    found = []
    for key in list(was) + [key for key in now if key not in was]:
        old, new = was.get(key), now.get(key)
        if old and new and old[0] == new[0]:
            if old[1].weight != new[1].weight:
                found.append(Change(what, old[1], new[1], old[0]))
            continue
        found += [Change(what, old[1], None, old[0])] if old else []
        found += [Change(what, None, new[1], new[0])] if new else []
    return found


def _prizes(config: dict[str, Any], weight: str) -> dict[Any, tuple[Any, Weight]]:
    return _weights(
        (p["id"], Gives(p["videos"], p["tries"], p["discount"], p["coupon"]), p[weight])
        for p in config.get("prizes", [])
    )


def changes(was: dict[str, Any], now: dict[str, Any]) -> list[Change]:
    """The difference of two snapshots of the same kind."""
    found = _moved("prize", _prizes(was, "weight"), _prizes(now, "weight"))
    found += _moved("paid", _prizes(was, "paid_weight"), _prizes(now, "paid_weight"))
    sectors = [
        _weights((key, stars, weight) for key, stars, weight in config.get("sectors", []))
        for config in (was, now)
    ]
    found += _moved("sector", *sectors)
    for key, new in now["settings"].items():
        old = was["settings"].get(key)
        if old != new:
            found.append(Change(key, old, new))
    if was.get("key_stars") != now.get("key_stars"):
        found.append(Change("key_stars", was.get("key_stars"), now.get("key_stars")))
    return found
