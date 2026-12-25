"""Editing «Барабаны»: its prizes, its switch and its limits (the bot's «🎰 Барабаны»).

Every rule (rules.py) is checked before anything is written, so a refusal leaves the database as it
was. The table of prizes starts empty and is filled one prize at a time, which is why the rules
about what a working game needs hold only while its switch is on. A change may not make a try worth
more than its limit (terms.py) or won tries endless; one that brings an already too generous table
down is let through. The owner's page changes everything at once (table.py) by the same rules. The
room's wheel and the price of a try are edited elsewhere (room_editor.py, games/editor.py): they ask
terms.py first."""

from collections.abc import Sequence
from dataclasses import dataclass, replace

from shop_bot.db.models.reels import ReelPrize
from shop_bot.repos.uow import Uow
from shop_bot.services import admin_journal
from shop_bot.services.errors import Notice
from shop_bot.services.games.policy import BOUGHT
from shop_bot.services.games.prize import videos_word
from shop_bot.services.games.reels import fund, gears
from shop_bot.services.games.reels.economics import FREE, Average, average
from shop_bot.services.games.reels.names import SYMBOL_NAMES
from shop_bot.services.games.reels.rules import Setup, check_change, check_prize
from shop_bot.services.games.reels.terms import SWITCH, Terms, hold, terms_now

SETTINGS = {  # key -> its range; 0 of a cap or of «big from»: no limit
    "reels_week_stars_cap": (0, 100_000),
    "reels_week_video_cap": (0, 10_000),
    "reels_day_tries_cap": (0, 10_000),
    "reels_big_stars": (0, 100_000),
    "reels_fund_pct": (0, 100),
}
FIELDS = ("kind", "amount", "symbol", "length", "rows", "weight", "paid_weight")
NO_PRIZE = "Приз не найден."
BAD_SETTING = "Нужно целое число от {low} до {high}."


@dataclass(frozen=True)
class Outlook:
    """What the screens show: what a free or won try and a bought one give on average, and by
    source the share of the price each gives, without the gears and with all of them in every spin
    (None: won tries never end)."""

    free: Average
    bought: Average
    plain: dict[str, float | None]
    geared: dict[str, float | None]
    terms: Terms

    @property
    def most(self) -> dict[str, float | None]:
        """What the limits are for: the gears as they are switched, all of them in every spin."""
        return self.geared if self.terms.gears else self.plain


def outlook_of(prizes: Sequence[ReelPrize], terms: Terms) -> Outlook:
    plain, geared = (
        {source: replace(terms, gears=on).share(prizes, source) for source in (FREE, BOUGHT)}
        for on in (False, True)
    )
    return Outlook(average(prizes, FREE), average(prizes, BOUGHT), plain, geared, terms)


async def outlook(uow: Uow, prizes: Sequence[ReelPrize]) -> Outlook:
    return outlook_of(prizes, await terms_now(uow))


async def prize_of(uow: Uow, prize_id: int) -> ReelPrize:
    prize = await uow.reels.prizes.get(prize_id)
    if prize is None:
        raise Notice(NO_PRIZE)
    return prize


async def setup_now(uow: Uow) -> Setup:
    """The game as it is; an edit asks after `hold`."""
    return Setup(
        prizes=await uow.reels.prizes.all(),
        terms=await terms_now(uow),
        on=await uow.settings.get_bool(SWITCH),
        big=await uow.settings.get_int(fund.BIG_STARS),
    )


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
    await hold(uow)
    was = await setup_now(uow)
    check_prize(prize, was.prizes)
    check_change(was, replace(was, prizes=[*was.prizes, prize]))
    added = await uow.reels.prizes.add(prize)
    admin_journal.note(uow, uow.actor, "prize_add", f"«Барабаны»: {_terms(added)}")
    return added


async def write_prize(uow: Uow, prize: ReelPrize, **changes: object) -> None:
    """Writes what the rules have let through."""
    before = _terms(prize)
    await uow.reels.prizes.update(prize, **changes)
    target = f"«Барабаны»: приз №{prize.id}"
    admin_journal.changed(uow, uow.actor, "prize_edit", target, before, _terms(prize))


async def edit_prize(uow: Uow, prize: ReelPrize, **changes: object) -> None:
    """Changes the named fields (FIELDS) together: a new kind comes with its amount."""
    number = prize.id
    await hold(uow)
    was = await setup_now(uow)  # and `prize` with its prizes, as it is now
    prizes = was.prizes
    if number not in {p.id for p in prizes}:
        raise Notice(NO_PRIZE)
    values = {field: getattr(prize, field) for field in FIELDS} | changes
    after = ReelPrize(id=number, **values)  # never added to the session
    check_prize(after, [p for p in prizes if p.id != prize.id])
    check_change(was, replace(was, prizes=[after if p.id == prize.id else p for p in prizes]))
    await write_prize(uow, prize, **changes)


async def delete_prize(uow: Uow, prize: ReelPrize) -> None:
    number = prize.id
    await hold(uow)
    was = await setup_now(uow)
    if number not in {p.id for p in was.prizes}:
        raise Notice(NO_PRIZE)
    check_change(was, replace(was, prizes=[p for p in was.prizes if p.id != prize.id]))
    target = f"«Барабаны»: {_terms(prize)}"
    await uow.reels.prizes.delete(prize)
    admin_journal.note(uow, uow.actor, "prize_delete", target)


async def set_switch(uow: Uow, enabled: bool) -> None:
    """Turning the game on asks for everything a working game needs; off is always allowed."""
    await hold(uow)
    if enabled:
        was = await setup_now(uow)
        check_change(was, replace(was, on=True))
    await uow.settings.set(SWITCH, "1" if enabled else "0")


async def set_gears(uow: Uow, enabled: bool) -> None:
    """«Лови шестерёнки». They make every try worth more, so a working game is judged with them."""
    await hold(uow)
    if enabled:
        was = await setup_now(uow)
        check_change(was, replace(was, terms=replace(was.terms, gears=True)))
    await uow.settings.set(gears.SWITCH, "1" if enabled else "0")


def check_setting(key: str, value: int) -> None:
    if key not in SETTINGS:
        raise Notice("Такой настройки нет.")
    low, high = SETTINGS[key]
    if not low <= value <= high:
        raise Notice(BAD_SETTING.format(low=low, high=high))


async def set_setting(uow: Uow, key: str, value: int) -> None:
    check_setting(key, value)
    await hold(uow)
    if key == fund.BIG_STARS:
        was = await setup_now(uow)
        check_change(was, replace(was, big=value))
    await uow.settings.set(key, str(value))
