"""The owner's report on the secret room's wheel: what a key really gave in the last N days, next
to what its sectors promised, and which game the keys came from. Admins' spins are not counted."""

from collections import defaultdict
from dataclasses import dataclass
from datetime import datetime, timedelta

from shop_bot.db.models.play_stats import GameConfig
from shop_bot.repos.game_report import Visits
from shop_bot.repos.room_report import RoomGroup
from shop_bot.repos.span import Span
from shop_bot.repos.uow import Uow
from shop_bot.services.games.room import FREE_CAP

KIND = "room"


@dataclass(frozen=True)
class RoomReport:
    players: int
    spins: int
    limited: int  # the spins with the big sectors closed
    stars: int
    planned: float  # the stars these very spins were to give
    sectors: list[tuple[int, int, float]]  # (stars, came out, should have)
    origins: dict[tuple[str | None, str | None], tuple[int, int]]
    refusals: dict[str, int]
    visits: Visits


def _open(config: GameConfig, limited: bool) -> list[tuple[int, int]]:
    """(stars, weight) of the sectors such a spin was drawn from (room.open_weights)."""
    cap = int(config.data["settings"][FREE_CAP] or 0)
    sectors = [(stars, weight) for _, stars, weight in config.data["sectors"]]
    return [(s, w if s <= cap else 0) for s, w in sectors] if limited else sectors


def _expected(groups: list[RoomGroup], configs: dict[int, GameConfig]) -> dict[int, float]:
    found: dict[int, float] = defaultdict(float)
    for g in groups:
        sectors = _open(configs[g.config_id], g.limited)
        total = sum(weight for _, weight in sectors)
        for stars, weight in sectors:
            if weight > 0:
                found[stars] += g.spins * weight / total
    return found


async def room_report(uow: Uow, days: int, now: datetime) -> RoomReport:
    """The report of the `days` days before `now` (naive UTC)."""
    span = Span(now - timedelta(days=days), now)
    groups = await uow.reports.room.groups(span)
    configs = await uow.reports.game.configs({g.config_id for g in groups})
    counts: dict[int, int] = defaultdict(int)
    for g in groups:
        counts[g.stars] += g.spins
    expected = _expected(groups, configs)
    return RoomReport(
        players=await uow.reports.room.players(span),
        spins=sum(g.spins for g in groups),
        limited=sum(g.spins for g in groups if g.limited),
        stars=sum(g.spins * g.stars for g in groups),
        planned=sum(stars * n for stars, n in expected.items()),
        sectors=[(s, counts[s], expected[s]) for s in sorted(counts.keys() | expected.keys())],
        origins=await uow.reports.room.origins(span),
        refusals=await uow.reports.game.refusals(KIND, span),
        visits=await uow.reports.game.visits(KIND, span),
    )
