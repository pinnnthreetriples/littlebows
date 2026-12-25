"""What a prize pool gives on average, as the owner sees it in the bot's card and in the Mini App's
editor.

One play gives q = Σw·videos / Σw videos and m = Σw·tries / Σw won tries. A won try is played
again and may win another, so one free try gives q + q·m + q·m² + … = q / (1 − m) videos in the
end. When m ≥ 1 a try wins back at least one try on average: the chain never ends.

With `paid` the same is counted by the weights for bought tries (`paid_weight`): what one play of
a bought try gives (a prize of weight 0 counts as 0 there too). The hidden limits of the free tries (policy.py) are not counted here: they
depend on what each player won lately."""

from collections.abc import Iterable
from dataclasses import dataclass

from shop_bot.db.models.games import GamePrize
from shop_bot.repos.uow import Uow
from shop_bot.services.errors import Notice
from shop_bot.services.games import first_paid, new_game
from shop_bot.services.games.policy import paid_weight
from shop_bot.services.games.tries import BEST_OFF, cheapest

MAX_RTP = 0.85  # max expected star payout per paid spin star (keeps house edge >= 15%)
ENDLESS_ERROR = (
    "Нельзя: при таких весах попытки дают ≥ 1 новой попытки в среднем (бесконечный цикл)."
)
HIGH_RTP_ERROR = "Нельзя: отдача платного прокрута {rtp:.1f}% превышает лимит {limit:.0f}%."
BIG_PACK = "Самый большой набор попыток продаётся со скидкой {off}%. {why}"
FIRST_PLAYS = "Щедрые первые купленные попытки. {why}"


@dataclass(frozen=True)
class Economics:
    videos_per_play: float  # q
    tries_per_play: float  # m
    videos_per_free_try: float | None  # q / (1 − m); None when the chain never ends

    @property
    def endless(self) -> bool:
        return self.videos_per_free_try is None


def economics(prizes: Iterable[GamePrize], *, paid: bool = False) -> Economics:
    """The averages over all the pool's prizes by their weights (a negative weight counts as 0)."""
    weighted = [(paid_weight(p) if paid else max(p.weight, 0), p) for p in prizes]
    total = sum(w for w, _ in weighted)
    if not total:
        return Economics(0.0, 0.0, 0.0)
    q = sum(w * p.videos_count for w, p in weighted) / total
    m = sum(w * p.tries_count for w, p in weighted) / total
    return Economics(q, m, q / (1 - m) if m < 1 else None)


def room_average(sectors: Iterable[tuple[int, int]]) -> float:
    """Average stars paid per key across room wheel `(stars, weight)` sectors."""
    weighted = [(max(weight, 0), max(stars, 0)) for stars, weight in sectors]
    total = sum(w for w, _ in weighted)
    return sum(w * s for w, s in weighted) / total if total else 0.0


def paid_rtp(
    prizes: Iterable[GamePrize], sectors: Iterable[tuple[int, int]], spin_price: float
) -> float | None:
    """Expected stars returned per star spent on a paid spin; None when chain is endless."""
    eco = economics(prizes, paid=True)
    if eco.endless:
        return None
    keys_per_spin = eco.videos_per_free_try or 0.0
    if keys_per_spin <= 0:
        return 0.0
    if spin_price <= 0:
        return None
    return keys_per_spin * room_average(sectors) / spin_price


def check_rtp(
    prizes: Iterable[GamePrize], sectors: Iterable[tuple[int, int]], spin_price: float
) -> None:
    """Raises Notice when paid spin weights loop forever or exceed MAX_RTP."""
    room_list = list(sectors)
    if not room_list:
        return
    rtp = paid_rtp(prizes, room_list, spin_price)
    if rtp is None:
        raise Notice(ENDLESS_ERROR)
    if rtp > MAX_RTP:
        raise Notice(HIGH_RTP_ERROR.format(rtp=rtp * 100, limit=MAX_RTP * 100))


def with_paid(prizes: Iterable[GamePrize], paid: Iterable[int]) -> list[GamePrize]:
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


async def check_live_rtp(
    uow: Uow,
    *,
    prizes: Iterable[GamePrize] | None = None,
    sectors: list[tuple[int, int]] | None = None,
    spin_price: int | None = None,
    first: tuple[int, int] | None = None,
    only_when_open: bool = False,
) -> None:
    """Checks RTP against the live pool, room wheel and spin price from the database, then at what a
    try costs in the pack with the biggest discount (tries.py: less is paid for the same prizes),
    then once more for a player's first bought plays (first_paid.py: how many, the boost in
    percents), which win more. Those are judged at the cheapest pack they can make up whole."""
    if only_when_open and not await uow.settings.get_bool(new_game.SWITCH):
        return
    if prizes is None:
        tiers = await uow.games.tiers()
        prizes = await uow.games.prizes(tiers[0].id) if tiers else []
    pool = list(prizes)
    if sectors is None:
        sectors = [(s.stars, s.weight) for s in await uow.wallet.sectors()]
    if spin_price is None:
        spin_price = await uow.settings.get_int("game_try_price_stars")
    check_rtp(pool, sectors, spin_price)
    try:
        check_rtp(pool, sectors, cheapest(spin_price))
    except Notice as refusal:
        raise Notice(BIG_PACK.format(off=BEST_OFF, why=refusal)) from refusal
    plays, boost = first or await first_paid.now(uow)
    if plays <= 0:
        return
    kinder = with_paid(pool, first_paid.weights(pool, [paid_weight(p) for p in pool], boost))
    try:
        check_rtp(kinder, sectors, cheapest(spin_price, plays))
    except Notice as refusal:
        raise Notice(FIRST_PLAYS.format(why=refusal)) from refusal
