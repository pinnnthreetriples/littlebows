"""The rules of the games' prizes, checked before an edit writes anything (editor.py): what a
prize may give, the wheel's room for different prizes, what an enabled game keeps."""

from shop_bot.db.models.games import GamePrize
from shop_bot.repos.uow import Uow
from shop_bot.services.errors import Notice
from shop_bot.services.games import scenarios
from shop_bot.services.games.pool import (
    WHEEL_SECTORS,
    Kind,
    Sector,
    kind_of,
    sector_key,
    sectors_over,
)
from shop_bot.services.games.prize import prize_name

ONE_KIND = "Приз даёт или видео, или попытку, или скидку — что-то одно."
DISCOUNT_MIN, DISCOUNT_MAX = 1, 90  # the percent of a discount prize
DISCOUNT_RANGE = f"Скидка — целое число процентов от {DISCOUNT_MIN} до {DISCOUNT_MAX}."
NEEDS_PRIZE = "Нельзя: в включённой игре должен остаться приз с видео."
NEEDS_EMPTY = "Нельзя: в включённой игре должен остаться пустой приз («Пусто»)."
NEEDS_SCENARIO = (
    "Нельзя: приз «{name}» нужен сценариям новичков. Сначала выключите их: "
    "«📊 Статистика → 🎬 Сценарии»."
)
TOO_MANY_SECTORS = (
    "Нельзя: на колесе {count} секторов, разных призов больше не поместится. Такой же приз, "
    "как уже есть, добавить можно — он встанет в его сектор. Для нового сначала удалите "
    "или измените другой."
)
ZERO_SHOWN = (
    "Нельзя: у приза вес 0 — игроки видят шанс 0%, поэтому и вес для купленных попыток должен "
    "быть 0."
)


def shown_weight_rule(weight: int, paid_weight: int) -> None:
    """A prize the players see at 0% never comes out with a bought try either."""
    if weight <= 0 < paid_weight:
        raise Notice(ZERO_SHOWN)


def one_kind(kind: Kind) -> None:
    if sum(value > 0 for value in kind) > 1:
        raise Notice(ONE_KIND)
    if kind[2] and not DISCOUNT_MIN <= kind[2] <= DISCOUNT_MAX:
        raise Notice(DISCOUNT_RANGE)


async def fits_wheel(uow: Uow, prize: GamePrize | None, after: Sector) -> None:
    """Refuses a change after which the pool has more different prizes than the wheel has
    sectors (`prize` None: a new prize). A pool over the limit from before may keep its prizes
    and change them in any way that does not add one more."""
    prizes = await uow.games.prizes((await uow.games.main_tier()).id)
    before = [sector_key(p) for p in prizes]
    now = [after if prize is not None and p.id == prize.id else sector_key(p) for p in prizes]
    if prize is None:
        now.append(after)
    if sectors_over(now) and len(set(now)) > len(set(before)):
        raise Notice(TOO_MANY_SECTORS.format(count=WHEEL_SECTORS))


async def check_after(uow: Uow, prize: GamePrize, after: Kind | None) -> None:
    """Before a change, nothing written yet: while a game is enabled, the pool still has
    something to win once `prize` gives `after` (None: it is deleted). A refusal leaves the
    database as it was."""
    if not await uow.games.games(only_enabled=True):
        return
    kinds: list[Kind] = []
    for tier in await uow.games.tiers(only_enabled=True):
        for p in await uow.games.prizes(tier.id):
            kind = after if p.id == prize.id else kind_of(p)
            if kind is not None:
                kinds.append(kind)
    if not any(kind[0] > 0 for kind in kinds):
        raise Notice(NEEDS_PRIZE)
    if not any(max(kind) <= 0 for kind in kinds):  # a discount is not an empty prize
        raise Notice(NEEDS_EMPTY)


async def keep_scenario_tries(uow: Uow, prize: GamePrize, after: Kind | None) -> None:
    """Refuses to take away a game's last prize of tries an enabled scenario gives."""
    tries = prize.tries_count
    if prize.videos_count or prize.discount_pct or not tries or after == (0, tries, 0):
        return
    if tries not in scenarios.tries_of(await uow.scenarios.scenarios(only_enabled=True)):
        return
    same = [
        p
        for p in await uow.games.prizes(prize.tier_id)
        if p.id != prize.id and kind_of(p) == (0, tries, 0)
    ]
    if not same:
        raise Notice(NEEDS_SCENARIO.format(name=prize_name(0, tries)))


def kind_after(
    prize: GamePrize, videos: int | None, tries: int | None, discount: int | None = None
) -> Kind:
    """Setting videos, a try or a discount alone turns the prize into that kind: what was not
    asked for goes to 0."""
    asked = (videos, tries, discount)
    turns = any(asked)  # a positive value makes the prize of its kind
    new = [
        (0 if turns else now) if value is None else value
        for value, now in zip(asked, kind_of(prize), strict=True)
    ]
    return new[0], new[1], new[2]
