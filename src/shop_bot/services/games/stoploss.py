"""The weekly correction of the paid wheel: when the players really got back more (or less) stars
than the wheel is set to give, the videos come out of bought tries less (or more) often for the
next week. Off until the owner turns it on.

Once in WINDOW, at the first bought play after it, `recount` compares

    fact   = the stars won in the room / the bought plays at a try's price (as the tab «ДЕНЬГИ»
             counts, economy_report.turnover), over WINDOW, both of the pool games alone:
             nothing «Барабаны» takes or gives moves it (`room_won`)
    target = the return the wheel is set to (payout.state: its model)

and sets  factor = the factor before × target / fact, kept within LOW…HIGH. With fewer bought
plays than `stoploss_min_plays` chance alone explains the difference: the factor goes back to 1.
A bought try then draws every prize of videos with its weight × factor (`weights`); the weights the
owner set are never rewritten, so turning the correction off gives them back at once. It is no
promise to a player: nothing here knows who plays, only how the week went for everyone."""

from collections.abc import Sequence
from datetime import datetime, timedelta
from typing import Any

from shop_bot.db.models.games import GamePrize
from shop_bot.db.models.payout import PayoutCorrection
from shop_bot.repos.span import Span
from shop_bot.repos.uow import Uow
from shop_bot.repos.wallet import iso
from shop_bot.services.games import payout
from shop_bot.services.games.economy_report import turnover

ENABLED = "stoploss_enabled"
FACTOR = "stoploss_factor"  # in thousandths: "1000" is 1
AT = "stoploss_at"  # the last recount, ISO, naive UTC; "": never
MIN_PLAYS = "stoploss_min_plays"
WINDOW = timedelta(days=7)
LOW, HIGH = 0.5, 1.5
SHOWN = 5  # the last recounts the editor shows


def factor_after(before: float, target: float, fact: float) -> float:
    """The factor for the next week: the one before, moved by how far the fact is from the
    target; a week that gave nothing back moves it to the top."""
    moved = before * target / fact if fact > 0 else HIGH
    return min(max(moved, LOW), HIGH)


def weights(prizes: Sequence[GamePrize], drawn: Sequence[int], factor: float) -> tuple[int, ...]:
    """The weights of a bought try's draw with the videos' ones multiplied by `factor`. A prize
    that can come out keeps at least 1."""
    return tuple(
        max(round(w * factor), 1) if w > 0 and p.videos_count > 0 else w
        for p, w in zip(prizes, drawn, strict=True)
    )


async def room_won(uow: Uow, span: Span) -> int:
    """The room's stars that the pool games gave. A spin of the room is paid with a key and keys
    are also got for videos sold from «Барабаны»; a key has no origin, so the win is scaled by
    the pool games' share of the keys sold in the span."""
    won = (await uow.economy.moves(span)).get("win", 0)
    pool, every = await uow.economy.keys_sold(span)
    return won if pool == every else round(won * pool / every)


async def recount(uow: Uow, prizes: Sequence[GamePrize], now: datetime) -> float:
    """Counts the last WINDOW, writes the factor and the log's row; returns the factor."""
    span = Span(now - WINDOW, now)
    plays = (await uow.economy.plays(span, paid=True)).plays
    spent, paid_out = await turnover(uow, plays), await room_won(uow, span)
    target = (await payout.state(uow, prizes))["rtp"]
    before = await uow.settings.get_int(FACTOR) / 1000
    enough = plays >= await uow.settings.get_int(MIN_PLAYS) and spent > 0 and target is not None
    factor = factor_after(before, target, paid_out / spent) if enough else 1.0
    await uow.settings.set(FACTOR, str(round(factor * 1000)))
    await uow.settings.set(AT, now.isoformat())
    uow.add(
        PayoutCorrection(
            plays=plays,
            spent=spent,
            paid_out=paid_out,
            target=target or 0.0,
            factor=factor,
            created_at=now,
        )
    )
    await uow.flush()
    return factor


async def bought_weights(
    uow: Uow, prizes: Sequence[GamePrize], drawn: Sequence[int], now: datetime
) -> tuple[int, ...]:
    """The weights of a bought try's draw (`drawn`: as the owner set them) after the week's
    correction; recounts it when WINDOW has passed. In the play's transaction, under its lock."""
    if not await uow.settings.get_bool(ENABLED):
        return tuple(drawn)
    at = await uow.settings.get(AT)
    if not at or now - datetime.fromisoformat(at) >= WINDOW:
        factor = await recount(uow, prizes, now)
    else:
        factor = await uow.settings.get_int(FACTOR) / 1000
    return weights(prizes, drawn, factor)


async def set_enabled(uow: Uow, enabled: bool) -> None:
    """On: the first bought play recounts at once. Off: the owner's weights, as they are."""
    await uow.settings.set(ENABLED, "1" if enabled else "0")
    await uow.settings.set(AT, "")
    await uow.settings.set(FACTOR, "1000")


async def state(uow: Uow) -> dict[str, Any]:
    """For the editor: the switch, the factor in use and the last recounts, newest first."""
    rows = await uow.economy.corrections(SHOWN)
    return {
        "enabled": await uow.settings.get_bool(ENABLED),
        "factor": await uow.settings.get_int(FACTOR) / 1000,
        "min_plays": await uow.settings.get_int(MIN_PLAYS),
        "days": WINDOW.days,
        "last": [
            {
                "at": iso(row.created_at),
                "plays": row.plays,
                "spent": row.spent,
                "paid_out": row.paid_out,
                "fact": row.paid_out / row.spent if row.spent > 0 else None,
                "target": row.target,
                "factor": row.factor,
            }
            for row in rows
        ],
    }
