"""Editing «Барабаны»: its prizes, its switch and its limits (the bot's «🎰 Барабаны»).

Every rule is checked before anything is written, so a refusal leaves the database as it was. The
table of prizes starts empty and is filled one prize at a time, which is why the rules about what a
working game needs hold only while its switch is on. A change may not take the return of a bought
try above MAX_RTP or make won tries endless; one that brings an already too generous table down is
let through. The room's wheel and the price of a try are edited elsewhere (room_editor.py,
games/editor.py): they ask terms.py first."""

from collections.abc import Sequence
from dataclasses import dataclass

from shop_bot.db.models.reels import ReelPrize
from shop_bot.repos.uow import Uow
from shop_bot.services import admin_journal
from shop_bot.services.errors import Notice
from shop_bot.services.games.policy import BOUGHT
from shop_bot.services.games.prize import videos_word
from shop_bot.services.games.reels import fund
from shop_bot.services.games.reels.draw import EMPTY, weight_of
from shop_bot.services.games.reels.economics import MAX_RTP, Average, average, returned
from shop_bot.services.games.reels.givers import GIVERS
from shop_bot.services.games.reels.grid import LENGTHS, ROWS, SYMBOLS
from shop_bot.services.games.reels.names import SYMBOL_NAMES
from shop_bot.services.games.reels.terms import SWITCH, terms_now

FREE = "free"  # the source that stands for the day's free try and the won ones
WEIGHT_MAX = 1_000_000
AMOUNTS = {  # kind -> the least and the most a prize of it gives
    "stars": (1, 100_000),
    "videos": (1, 100),
    "tries": (1, 100),
    "discount": (1, 90),
    "coupon": (1, 90),
}
SETTINGS = {  # key -> its range; 0 of a cap or of «big from»: no limit
    "reels_week_stars_cap": (0, 100_000),
    "reels_week_video_cap": (0, 10_000),
    "reels_day_tries_cap": (0, 10_000),
    "reels_big_stars": (0, 100_000),
    "reels_fund_pct": (0, 100),
}
FIELDS = ("kind", "amount", "symbol", "length", "rows", "weight", "paid_weight")

NO_KIND = "Нельзя: такого вида приза нет."
NO_LINE = "Нельзя: выберите картинку, 3 или 4 в ряд и 1 или 2 ряда."
EMPTY_PLAIN = "Нельзя: у приза «Пусто» нет картинки и количества."
SECOND_EMPTY = "Нельзя: приз «Пусто» уже есть, второй не нужен."
SAME_LINE = "Нельзя: такая линия уже занята другим призом — игрок не отличил бы их."
BAD_AMOUNT = "Количество для этого приза — целое число от {low} до {high}."
BAD_WEIGHT = "Вес — целое число от 0 до {high}."
BAD_SETTING = "Нужно целое число от {low} до {high}."
NEEDS_EMPTY = "Нельзя: во включённой игре (и чтобы включить) нужен приз «Пусто»."
NEEDS_WIN = (
    "Нельзя: во включённой игре (и чтобы включить) нужен хотя бы один выигрыш с весом "
    "больше 0 и для обычных, и для купленных билетов."
)
NEEDS_SMALL = (
    "Нельзя: во включённой игре (и чтобы включить) купленным билетам нужен хотя бы один некрупный "
    "выигрыш: крупные (от {big} ⭐) выпадают, только когда их покрывает доход игры."
)
ENDLESS = (
    "Нельзя: за один прокрут в среднем выпадает {tries:.2f} билета ({whose}) — выигранные билеты "
    "никогда не кончатся. Нужно меньше 1."
)
TOO_GENEROUS = (
    "Нельзя: купленный билет вернул бы {rtp:.1f}% своей цены, а можно не больше {limit:.0f}%."
)


@dataclass(frozen=True)
class Outlook:
    """What the screens show: both sources' averages and the return of a bought try."""

    free: Average
    bought: Average
    rtp: float | None  # None: won tries never end


async def outlook(uow: Uow, prizes: Sequence[ReelPrize]) -> Outlook:
    bought = average(prizes, BOUGHT)
    rtp = returned(bought, *await terms_now(uow))
    return Outlook(average(prizes, FREE), bought, rtp)


async def prize_of(uow: Uow, prize_id: int) -> ReelPrize:
    prize = await uow.reels.prizes.get(prize_id)
    if prize is None:
        raise Notice("Приз не найден.")
    return prize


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


def _check_prize(prize: ReelPrize, others: Sequence[ReelPrize]) -> None:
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


async def _check_playable(uow: Uow, prizes: Sequence[ReelPrize], big: int | None = None) -> None:
    """What a working game needs; `big` is the new «big from», when that is what changes."""
    if not any(prize.kind == EMPTY for prize in prizes):
        raise Notice(NEEDS_EMPTY)
    for source in (FREE, BOUGHT):
        if not any(weight_of(p, source) for p in prizes if p.kind != EMPTY):
            raise Notice(NEEDS_WIN)
    if big is None:
        big = await uow.settings.get_int(fund.BIG_STARS)
    dry = fund.BigPrizes(big, 0)  # with nothing in the fund a bought try still needs a win
    wins = [p for p in prizes if p.kind != EMPTY and weight_of(p, BOUGHT)]
    if not any(dry.payable(p.kind, p.amount, BOUGHT) for p in wins):
        raise Notice(NEEDS_SMALL.format(big=big))


async def _check_money(uow: Uow, before: Sequence[ReelPrize], after: Sequence[ReelPrize]) -> None:
    """Refuses endless tries and a return above MAX_RTP that `after` brings (or, against an empty
    `before`, simply has)."""
    for source, whose in ((FREE, "обычные билеты"), (BOUGHT, "купленные билеты")):
        tries = average(after, source).tries
        if tries >= 1 and average(before, source).tries < 1:
            raise Notice(ENDLESS.format(tries=tries, whose=whose))
    terms = await terms_now(uow)
    was = returned(average(before, BOUGHT), *terms)
    now = returned(average(after, BOUGHT), *terms)
    if now is None or was is None:
        return  # endless before and still: judged above
    if now > MAX_RTP + 1e-9 and now > was + 1e-9:
        raise Notice(TOO_GENEROUS.format(rtp=now * 100, limit=MAX_RTP * 100))


async def _check_table(uow: Uow, before: list[ReelPrize], after: list[ReelPrize]) -> None:
    await _check_money(uow, before, after)
    if await uow.settings.get_bool(SWITCH):
        await _check_playable(uow, after)


def _terms(prize: ReelPrize) -> str:
    """The prize for the admins' journal: «7 ⭐, 3 в ряд ×1 (🐴 Лошадь), вес 5, для купленных 5»."""
    n, kind = prize.amount, prize.kind
    gives = f"{n} ⭐"
    if kind != "stars":
        percent = n if kind in ("discount", "coupon") else 0
        videos, tries = (n if kind == name else 0 for name in ("videos", "tries"))
        gives = videos_word(videos, tries, percent, kind == "coupon")
    symbol = SYMBOL_NAMES.get(prize.symbol or "", prize.symbol)
    line = f", {prize.length} в ряд ×{prize.rows} ({symbol})" if symbol else ""
    return f"{gives}{line}, вес {prize.weight}, для купленных {prize.paid_weight}"


async def add_prize(
    uow: Uow,
    kind: str,
    amount: int = 0,
    symbol: str | None = None,
    length: int = 3,
    rows: int = 1,
    weight: int = 0,
    paid_weight: int = 0,
) -> ReelPrize:
    prize = ReelPrize(
        kind=kind,
        amount=amount,
        symbol=symbol,
        length=length,
        rows=rows,
        weight=weight,
        paid_weight=paid_weight,
    )
    prizes = await uow.reels.prizes.all()
    _check_prize(prize, prizes)
    await _check_table(uow, prizes, [*prizes, prize])
    added = await uow.reels.prizes.add(prize)
    admin_journal.note(uow, uow.actor, "prize_add", f"«Барабаны»: {_terms(added)}")
    return added


async def edit_prize(uow: Uow, prize: ReelPrize, **changes: object) -> None:
    """Changes the named fields (FIELDS) together: a new kind comes with its amount."""
    values = {field: getattr(prize, field) for field in FIELDS} | changes
    after = ReelPrize(id=prize.id, **values)  # never added to the session
    prizes = await uow.reels.prizes.all()
    _check_prize(after, [p for p in prizes if p.id != prize.id])
    await _check_table(uow, prizes, [after if p.id == prize.id else p for p in prizes])
    before = _terms(prize)
    await uow.reels.prizes.update(prize, **changes)
    target = f"«Барабаны»: приз №{prize.id}"
    admin_journal.changed(uow, uow.actor, "prize_edit", target, before, _terms(prize))


async def delete_prize(uow: Uow, prize: ReelPrize) -> None:
    prizes = await uow.reels.prizes.all()
    await _check_table(uow, prizes, [p for p in prizes if p.id != prize.id])
    target = f"«Барабаны»: {_terms(prize)}"
    await uow.reels.prizes.delete(prize)
    admin_journal.note(uow, uow.actor, "prize_delete", target)


async def set_switch(uow: Uow, enabled: bool) -> None:
    """Turning the game on asks for everything a working game needs; off is always allowed."""
    if enabled:
        prizes = await uow.reels.prizes.all()
        await _check_playable(uow, prizes)
        await _check_money(uow, [], prizes)
    await uow.settings.set(SWITCH, "1" if enabled else "0")


async def set_setting(uow: Uow, key: str, value: int) -> None:
    if key not in SETTINGS:
        raise Notice("Такой настройки нет.")
    low, high = SETTINGS[key]
    if not low <= value <= high:
        raise Notice(BAD_SETTING.format(low=low, high=high))
    if key == fund.BIG_STARS and await uow.settings.get_bool(SWITCH):
        await _check_playable(uow, await uow.reels.prizes.all(), value)
    await uow.settings.set(key, str(value))
