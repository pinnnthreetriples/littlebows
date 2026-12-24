"""«Набор целиком»: all the chances of the game changed at once (GET and PUT /api/admin/set).

A set holds the room's sectors and the gate of its big ones, both weights of every prize on the
wheel, the player's weekly video cap and the first bought plays' boost. Set one by one, in a wrong
order, they lose money on the way (a new wheel over the old room); here only the final combination
is judged, always, also while the game is closed, and with the boost of the first bought plays too. Prices, packs, the withdrawal, the gifts, the
scenarios, the switches and the other limits are not in a set and stay as they are.

A prize is found by what it gives (pool.kind_of). A set changes its two weights and nothing else:
one that names other prizes than the wheel has is refused, so is one while a kind is there twice.
The numbers a set replaced are kept in one setting (`BEFORE`), so they can be put back the same way."""

import json
from collections.abc import Iterable
from dataclasses import dataclass
from typing import Any

from shop_bot.db.models.games import GamePrize
from shop_bot.repos.uow import Uow
from shop_bot.services.errors import Notice
from shop_bot.services.games import editor, first_paid, limits, prize_rules, room_editor
from shop_bot.services.games.economics import check_live_rtp
from shop_bot.services.games.pool import Kind, kind_of
from shop_bot.services.games.prize import videos_word
from shop_bot.services.games.room import FREE_CAP, TOP_DEPOSIT, wheel

BEFORE = "economy_set_before"
TWICE = "Приз «{name}» есть дважды. Набор ставится, только когда все призы разные."
OTHER_PRIZES = "Призы в наборе и на колесе разные. {what} Сделайте их одинаковыми и повторите."
NOT_IN_SET = "Нет в наборе: {names}."
NOT_ON_WHEEL = "Нет на колесе: {names}."
FIRST_PLAYS = "Щедрые первые купленные попытки. {why}"


@dataclass(frozen=True)
class EconomySet:
    """Checked values (webapp/admin_set.py)."""

    sectors: list[tuple[int, int]]  # (stars, weight) in the wheel's order
    gate: tuple[int, int]  # room_editor.check_gate
    weights: dict[Kind, tuple[int, int]]  # what a prize gives: (weight, paid weight)
    week_videos: int  # 0: no limit
    first: tuple[int, int]  # first_paid.py: the plays, the boost in percents


async def _prizes(uow: Uow) -> list[GamePrize]:
    return await uow.games.prizes((await uow.games.main_tier()).id)


async def set_json(uow: Uow) -> dict[str, Any]:
    """The numbers now, in the form a set is sent in."""
    return {
        "sectors": [{"stars": s, "weight": w} for _, s, w in await wheel(uow)],
        "top_deposit": await uow.settings.get_int(TOP_DEPOSIT),
        "free_cap": await uow.settings.get_int(FREE_CAP),
        "prizes": [
            dict(zip(("videos", "tries", "discount"), kind_of(p), strict=True))
            | {"weight": p.weight, "paid_weight": p.paid_weight}
            for p in await _prizes(uow)
        ],
        "week_video_cap": (await limits.caps(uow)).week_videos,
        "first_plays": await uow.settings.get_int(first_paid.PLAYS),
        "first_boost": await uow.settings.get_int(first_paid.BOOST),
    }


async def before_json(uow: Uow) -> dict[str, Any] | None:
    """The numbers the last set replaced; None: no set was put yet."""
    stored = await uow.settings.get(BEFORE)
    return json.loads(stored) if stored else None


def _names(kinds: Iterable[Kind]) -> str:
    return ", ".join(videos_word(*kind) for kind in kinds)


def _check_prizes(prizes: list[GamePrize], asked: Iterable[Kind]) -> None:
    """The set names exactly the wheel's prizes, each of them once."""
    there = [kind_of(p) for p in prizes]
    for kind in there:
        if there.count(kind) > 1:
            raise Notice(TWICE.format(name=videos_word(*kind)))
    missing = [kind for kind in there if kind not in asked]
    extra = [kind for kind in asked if kind not in there]
    if missing or extra:
        what = [NOT_IN_SET.format(names=_names(missing))] if missing else []
        what += [NOT_ON_WHEEL.format(names=_names(extra))] if extra else []
        raise Notice(OTHER_PRIZES.format(what=" ".join(what)))


def _with_paid(prizes: list[GamePrize], paid: Iterable[int]) -> list[GamePrize]:
    """The same prizes with other weights for bought tries, for the return check only."""
    return [
        GamePrize(
            videos_count=p.videos_count,
            tries_count=p.tries_count,
            discount_pct=p.discount_pct,
            weight=p.weight,
            paid_weight=weight,
        )
        for p, weight in zip(prizes, paid, strict=True)
    ]


async def _check_return(uow: Uow, prizes: list[GamePrize], new: EconomySet) -> None:
    """What the set's bought tries give back, the first ones (first_paid.py) apart: they win more."""
    paid = [new.weights[kind_of(p)][1] for p in prizes]
    await check_live_rtp(uow, prizes=_with_paid(prizes, paid), sectors=new.sectors)
    plays, boost = new.first
    if plays:
        kinder = _with_paid(prizes, first_paid.weights(prizes, paid, boost))
        try:
            await check_live_rtp(uow, prizes=kinder, sectors=new.sectors)
        except Notice as refusal:
            raise Notice(FIRST_PLAYS.format(why=refusal)) from refusal


async def apply(uow: Uow, new: EconomySet) -> None:
    """Checks the whole set, then writes it. A set of the numbers already there changes nothing:
    sent twice, it does not take the way back."""
    # the database's one writer from here on: two admins at once would each be checked against the
    # numbers before the other, and what is written would be a mixture nobody checked
    await uow.video_starter.lock(0)
    prizes = await _prizes(uow)
    _check_prizes(prizes, new.weights)
    for prize in prizes:
        prize_rules.shown_weight_rule(*new.weights[kind_of(prize)])
    await _check_return(uow, prizes, new)
    was = await set_json(uow)
    # the weights first: the room's own check then reads the new wheel, not the one before
    for prize in prizes:
        editor.write_weights(uow, prize, *new.weights[kind_of(prize)])
    await room_editor.save_room_wheel(uow, new.sectors, None, None, gate=new.gate)
    await limits.set_cap(uow, "week_videos", new.week_videos)
    await uow.settings.set(first_paid.PLAYS, str(new.first[0]))
    await uow.settings.set(first_paid.BOOST, str(new.first[1]))
    await uow.flush()
    if await set_json(uow) != was:
        await uow.settings.set(BEFORE, json.dumps(was))
