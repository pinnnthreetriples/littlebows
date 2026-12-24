"""What a table of prizes of «Барабаны» must be: each prize by itself, a working game, what the
gears need, and how much its tries may give. Pure: the editors (editor.py, table.py) read what is
there now, ask here and write."""

from collections.abc import Sequence
from dataclasses import dataclass

from shop_bot.db.models.reels import EMPTY, ReelPrize
from shop_bot.services.errors import Notice
from shop_bot.services.games.policy import BOUGHT
from shop_bot.services.games.reels import fund, gears, limits
from shop_bot.services.games.reels.draw import weight_of
from shop_bot.services.games.reels.economics import FREE, average
from shop_bot.services.games.reels.givers import GIVERS
from shop_bot.services.games.reels.grid import LENGTHS, ROWS, SYMBOLS
from shop_bot.services.games.reels.terms import Terms, check_shares

WEIGHT_MAX = 1_000_000
AMOUNTS = {  # kind -> the least and the most a prize of it gives
    "stars": (1, 100_000),
    "videos": (1, 100),
    "tries": (1, 100),
    "discount": (1, 90),
    "coupon": (1, 90),
}
LEAST_EMPTY = 0.35  # with the gears on: they are made of the empty spins

NO_KIND = "Нельзя: такого вида приза нет."
NO_LINE = "Нельзя: выберите картинку, 3 или 4 в ряд и 1 или 2 ряда."
EMPTY_PLAIN = "Нельзя: у приза «Пусто» нет картинки и количества."
SECOND_EMPTY = "Нельзя: приз «Пусто» уже есть, второй не нужен."
SAME_LINE = "Нельзя: такая линия уже занята другим призом — игрок не отличил бы их."
BAD_AMOUNT = "Количество для этого приза — целое число от {low} до {high}."
BAD_WEIGHT = "Вес — целое число от 0 до {high}."
NEEDS_EMPTY = "Нельзя: во включённой игре (и чтобы включить) нужен приз «Пусто»."
NEEDS_WIN = (
    "Нельзя: во включённой игре (и чтобы включить) нужен хотя бы один выигрыш с шансом "
    "больше 0 и для обычных, и для купленных билетов."
)
NEEDS_SMALL = (
    "Нельзя: во включённой игре (и чтобы включить) купленным билетам нужен хотя бы один некрупный "
    "выигрыш: крупные (от {big} ⭐) выпадают, только когда их покрывают звёзды, потраченные в "
    "барабанах."
)
ENDLESS = (
    "Нельзя: за один прокрут в среднем выпадает {tries:.2f} билета ({whose}) — выигранные билеты "
    "никогда не кончатся. Нужно меньше 1."
)
GENEROUS = {
    BOUGHT: "Нельзя: купленный билет вернул бы {share:.1f}% своей цены{gears}, а можно не больше "
    "{limit:.0f}%.",
    FREE: "Нельзя: бесплатный или выигранный билет приносил бы {share:.1f}% цены билета{gears}, а "
    "можно не больше {limit:.0f}%.",
}
GEARS_EMPTY = (
    "Нельзя: пока включены шестерёнки, «Пусто» должно выпадать не реже {least:.0f}% ({whose}): "
    "шестерёнки превращают в приз только «Пусто». Было бы {share:.1f}%."
)
GEARS_COUPON = (
    "Нельзя: пока включены шестерёнки, нужен купон с шансом больше 0 для обычных билетов. Его не "
    "закрывают лимиты, и «поймал все — приз точно» остаётся правдой."
)
GEARS_SMALL = (
    "Нельзя: пока включены шестерёнки, купленным билетам нужен небольшой приз с шансом больше 0: "
    f"до {gears.SMALL_STARS} ⭐, один билет или купон. Такие и добавляют шестерёнки."
)
WHOSE = {FREE: "обычные билеты", BOUGHT: "купленные билеты"}


def check_amount(kind: str, amount: int) -> None:
    if kind not in AMOUNTS or kind not in GIVERS:
        raise Notice(NO_KIND)
    low, high = AMOUNTS[kind]
    if not low <= amount <= high:
        raise Notice(BAD_AMOUNT.format(low=low, high=high))


def check_weight(weight: int) -> None:
    if not 0 <= weight <= WEIGHT_MAX:
        raise Notice(BAD_WEIGHT.format(high=WEIGHT_MAX))


def _line(prize: ReelPrize) -> tuple[str | None, int, int]:
    return prize.symbol, prize.length, prize.rows


def check_prize(prize: ReelPrize, others: Sequence[ReelPrize]) -> None:
    """The prize by itself and beside the others."""
    check_weight(prize.weight)
    check_weight(prize.paid_weight)
    if prize.kind == EMPTY:
        if prize.symbol is not None or prize.amount:
            raise Notice(EMPTY_PLAIN)
        if any(other.kind == EMPTY for other in others):
            raise Notice(SECOND_EMPTY)
        return
    check_amount(prize.kind, prize.amount)
    if prize.symbol not in SYMBOLS or prize.length not in LENGTHS or prize.rows not in ROWS:
        raise Notice(NO_LINE)
    if any(other.kind != EMPTY and _line(other) == _line(prize) for other in others):
        raise Notice(SAME_LINE)


def _check_gears(prizes: Sequence[ReelPrize], dry: fund.BigPrizes) -> None:
    """What the gears need: empty spins to turn into a prize, and small prizes that are always
    open, so that all the gears caught can always be paid."""
    for source, whose in WHOSE.items():
        chances = average(prizes, source).chances
        share = sum(c for c, prize in zip(chances, prizes, strict=True) if prize.kind == EMPTY)
        if share < LEAST_EMPTY - 1e-9:
            told = {"least": LEAST_EMPTY * 100, "whose": whose, "share": share * 100}
            raise Notice(GEARS_EMPTY.format(**told))
    if not any(prize.kind == "coupon" and weight_of(prize, FREE) for prize in prizes):
        raise Notice(GEARS_COUPON)
    small = [p for p in prizes if gears.small(p) and weight_of(p, BOUGHT)]
    if not any(dry.payable(p.kind, p.amount, BOUGHT) for p in small):
        raise Notice(GEARS_SMALL)


@dataclass(frozen=True)
class Setup:
    """All that the rules look at together."""

    prizes: Sequence[ReelPrize]
    terms: Terms  # with the gears' switch
    on: bool  # the game is open to the players
    big: int  # a prize of so many stars is big (fund.py); 0: none is


def check_playable(game: Setup) -> None:
    """What a working game needs."""
    prizes, big = game.prizes, game.big
    if not any(prize.kind == EMPTY for prize in prizes):
        raise Notice(NEEDS_EMPTY)
    for source in (FREE, BOUGHT):
        if not any(weight_of(p, source) for p in prizes if p.kind != EMPTY):
            raise Notice(NEEDS_WIN)
    dry = fund.BigPrizes(big, 0)  # with nothing in the fund a bought try still needs a win
    wins = [p for p in prizes if p.kind != EMPTY and weight_of(p, BOUGHT)]
    if not any(dry.payable(p.kind, p.amount, BOUGHT) for p in wins):
        raise Notice(NEEDS_SMALL.format(big=big))
    if game.terms.gears:
        _check_gears(prizes, dry)


def check_money(
    was: tuple[Terms, Sequence[ReelPrize]], now: tuple[Terms, Sequence[ReelPrize]]
) -> None:
    """Refuses endless tries and a try worth more than its limit that `now` brings (or, against no
    prizes in `was`, simply has)."""
    for source, whose in WHOSE.items():
        before, after = (
            average(prizes, source, gears=terms.gears).tries for terms, prizes in (was, now)
        )
        if after >= 1 and before < 1:
            raise Notice(ENDLESS.format(tries=after, whose=whose))
    check_shares(was, now, GENEROUS)


def never(prize: ReelPrize, big: int, caps: limits.Caps) -> str | None:
    """Why free and won tries cannot draw this prize at all, whatever its weight for them: it is
    «big», or by itself over a player's «cap». Not a refusal: the owner is told."""
    if not weight_of(prize, FREE):
        return None
    if not fund.BigPrizes(big, 0).payable(prize.kind, prize.amount, FREE):
        return "big"
    return "cap" if limits.over(prize.kind, prize.amount, caps, limits.Won()) else None


def check_change(was: Setup, now: Setup) -> None:
    """Refuses a change of the game, however much of it changes at once. A game that is being turned
    on is judged whole. Any other change only by what it makes worse: a table already too generous
    may come down in steps. The gears switched in a game that is off make nothing worse yet."""
    before = [] if now.on and not was.on else was.prizes
    terms = was.terms if now.on and was.on else now.terms
    check_money((terms, before), (now.terms, now.prizes))
    if now.on:
        check_playable(now)
