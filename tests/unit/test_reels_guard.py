"""What a try of «Барабаны» may be worth at most, with all the gears in every spin, through every door
that moves it (services/games/reels/terms.py), and what the gears need of the table (rules.py)."""

import asyncio
from collections.abc import Awaitable, Callable

import pytest
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.reels import ReelPrize
from shop_bot.repos.uow import Uow
from shop_bot.services.errors import Notice
from shop_bot.services.games import editor as games_editor
from shop_bot.services.games.reels import editor, gears, rules, terms
from shop_bot.services.games.room_editor import save_room_wheel
from tests.reels_setup import no_prizes
from tests.webapp.contract_shapes import GAME

FREE_OVER = "[Бб]есплатная.* 25%"
BOUGHT_OVER = "купленная.* 76%"
PRICE = 25


def row(kind: str, amount: int, symbol: str | None, weight: int, paid: int) -> ReelPrize:
    return ReelPrize(kind=kind, amount=amount, symbol=symbol, weight=weight, paid_weight=paid)


def table() -> list[ReelPrize]:
    """A free try wins a video in a fifth of the spins, a bought one in a tenth. With a key worth 5
    stars and a try of 25 they give 4% and 2.8%, the bought one with the gears 6%."""
    return [
        row("empty", 0, None, 700, 720),
        row("coupon", 20, "s7", 100, 0),
        row("discount", 25, "s6", 0, 140),
        row("videos", 1, "s8", 200, 100),
        row("stars", 5, "s1", 0, 40),
    ]


async def _shop(uow: Uow, *prizes: ReelPrize, on: bool = True, geared: bool = True) -> None:
    await no_prizes(uow)
    uow.session.add_all(prizes or table())
    await uow.wallet.set_sectors([(0, 1), (10, 1)])
    await uow.settings.set(terms.PRICE, str(PRICE))
    await uow.settings.set(gears.SWITCH, "1" if geared else "0")
    await uow.settings.set(terms.SWITCH, "1" if on else "0")
    await uow.commit()


async def _named(uow: Uow, kind: str) -> ReelPrize:
    return next(p for p in await uow.reels.prizes.all() if p.kind == kind)


async def _state(uow: Uow) -> list[object]:
    await uow.flush()
    return [
        [(p.kind, p.amount, p.weight, p.paid_weight) for p in await uow.reels.prizes.all()],
        [(s.stars, s.weight) for s in await uow.wallet.sectors()],
        await uow.settings.many(terms.CHECKED),
    ]


# ---- a free try, through each door ----
async def _weight(uow: Uow, weight: int) -> None:
    await editor.edit_prize(uow, await _named(uow, "videos"), weight=weight)


async def _amount(uow: Uow, amount: int) -> None:
    await editor.edit_prize(uow, await _named(uow, "videos"), amount=amount)


async def _added(uow: Uow, stars: int) -> None:
    await editor.add_prize(uow, "stars", stars, "s2", weight=100)


async def _room(uow: Uow, stars: int) -> None:
    await save_room_wheel(uow, [(stars, 1)], None, None)


async def _price(uow: Uow, stars: int) -> None:
    await games_editor.set_try_price(uow, stars=stars)


@pytest.mark.parametrize(
    ("door", "fine", "over"),
    [(_weight, 400, 1_000_000), (_amount, 6, 7), (_added, 50, 70), (_room, 31, 32), (_price, 5, 3)],
)
async def test_a_free_try_over_a_quarter_of_the_price_is_refused(
    uow: Uow, door: Callable[[Uow, int], Awaitable[None]], fine: int, over: int
) -> None:
    await _shop(uow)
    if door is _weight:  # «Пусто» is not under its least here: only the worth decides
        await uow.settings.set(gears.SWITCH, "0")
        await uow.wallet.set_sectors([(9, 1)])
        await uow.commit()
    before = await _state(uow)
    with pytest.raises(Notice, match=FREE_OVER):
        await door(uow, over)
    assert await _state(uow) == before
    await door(uow, fine)


async def test_taking_the_empty_prize_away_is_a_door_too(uow: Uow) -> None:
    await _shop(uow, on=False, geared=False)
    await uow.wallet.set_sectors([(23, 1)])  # 4.6 stars of 25 while «Пусто» is there
    await uow.commit()
    with pytest.raises(Notice, match=FREE_OVER):
        await editor.delete_prize(uow, await _named(uow, "empty"))


async def test_turning_the_game_on_judges_a_free_try(uow: Uow) -> None:
    await _shop(uow, on=False)
    await uow.wallet.set_sectors([(40, 1)])  # nobody looks while the game is off
    await uow.commit()
    with pytest.raises(Notice, match=FREE_OVER):
        await editor.set_switch(uow, True)


# ---- the gears always caught ----
def generous() -> list[ReelPrize]:
    """Half of the bought spins win 10 stars."""
    return [
        row("empty", 0, None, 900, 500),
        row("coupon", 20, "s7", 100, 0),
        row("stars", 10, "s1", 0, 500),
    ]


async def test_the_return_counts_every_gear_as_caught(uow: Uow) -> None:
    """5 stars of 9 are 55.6%; the gears add the empty half, 5 stars more: 111.1%."""
    await _shop(uow, *generous())
    with pytest.raises(
        Notice, match=r"111\.1% своей цены \(если все шестерёнки есть в каждом прокруте\)"
    ):
        await games_editor.set_try_price(uow, stars=9)
    await editor.set_gears(uow, False)
    await games_editor.set_try_price(uow, stars=9)
    with pytest.raises(Notice, match=BOUGHT_OVER):
        await editor.set_gears(uow, True)
    assert await uow.settings.get(gears.SWITCH) == "0"
    await games_editor.set_try_price(uow, stars=17)  # 58.8% with them
    await editor.set_gears(uow, True)
    assert await uow.settings.get(gears.SWITCH) == "1"


async def test_the_gears_may_be_switched_in_a_game_that_is_off(uow: Uow) -> None:
    await _shop(uow, row("empty", 0, None, 1, 1), on=False, geared=False)
    await editor.set_gears(uow, True)
    with pytest.raises(Notice):
        await editor.set_switch(uow, True)


@pytest.mark.parametrize(
    ("kind", "change", "why"),
    [
        ("empty", {"weight": 160}, "не реже 35% .попытки даром.*34.8%"),
        ("empty", {"paid_weight": 150}, "не реже 35% .купленные попытки.*34.9%"),
        ("coupon", {"weight": 0}, "нужен купон"),
    ],
)
async def test_what_the_gears_need_is_kept_while_they_are_on(
    uow: Uow, kind: str, change: dict[str, int], why: str
) -> None:
    await _shop(uow)
    before = await _state(uow)
    with pytest.raises(Notice, match=why):
        await editor.edit_prize(uow, await _named(uow, kind), **change)
    assert await _state(uow) == before
    await editor.set_gears(uow, False)
    await editor.edit_prize(uow, await _named(uow, kind), **change)
    with pytest.raises(Notice, match=why):
        await editor.set_gears(uow, True)


async def test_a_bought_try_needs_a_small_prize_that_is_always_open(uow: Uow) -> None:
    await _shop(uow)
    await editor.edit_prize(uow, await _named(uow, "coupon"), paid_weight=140)
    await editor.edit_prize(uow, await _named(uow, "discount"), paid_weight=0)
    # coupon alone is not enough for bought tries (an active coupon closes it)
    with pytest.raises(Notice, match="небольшой приз"):
        await editor.edit_prize(uow, await _named(uow, "stars"), paid_weight=0)
    await editor.edit_prize(uow, await _named(uow, "coupon"), paid_weight=0)  # the stars are left
    with pytest.raises(Notice, match="небольшой приз"):
        await editor.edit_prize(uow, await _named(uow, "stars"), amount=11)
    with pytest.raises(Notice, match="небольшой приз"):
        await editor.set_setting(uow, "reels_big_stars", 5)  # then the fund may close them


# ---- two edits at once ----
Edit = Callable[[Uow], Awaitable[None]]


def _paid(weight: int) -> Edit:
    async def edit(uow: Uow) -> None:
        await editor.edit_prize(uow, await _named(uow, "videos"), paid_weight=weight)

    return edit


async def _dear_room(uow: Uow) -> None:
    await save_room_wheel(uow, [(100, 1)], None, None)


async def _cheap_try(uow: Uow) -> None:
    await games_editor.set_try_price(uow, stars=4)


def bought_only() -> list[ReelPrize]:
    """A bought try wins a video in a tenth of the spins: each edit below is fine by itself."""
    return [
        row("empty", 0, None, 900, 850),
        row("coupon", 20, "s7", 100, 0),
        row("discount", 25, "s6", 0, 50),
        row("videos", 1, "s8", 0, 100),
    ]


PAIRS: list[tuple[Edit, Edit]] = [
    (_paid(400), _dear_room),
    (_dear_room, _paid(400)),
    (_dear_room, _cheap_try),
    (_cheap_try, _dear_room),
]


@pytest.mark.parametrize(("first", "second"), PAIRS)
async def test_an_edit_judges_what_is_there_now_not_what_its_session_read(
    filedb: async_sessionmaker, first: Edit, second: Edit
) -> None:
    async with filedb() as one, filedb() as two:
        await _shop(Uow(one), *bought_only())
        seen = await _state(Uow(two))  # the second admin's screen, before the first one's edit
        kept = [await Uow(two).reels.prizes.all(), await Uow(two).wallet.sectors()]
        await first(Uow(one))
        await one.commit()
        with pytest.raises(Notice, match="85%"):  # the wheel's own guard may speak first
            await second(Uow(two))
        await two.rollback()
        assert await _state(Uow(two)) != seen and kept


@pytest.mark.parametrize(("first", "second"), PAIRS)
async def test_two_edits_at_once_never_pass_together(
    filedb: async_sessionmaker, first: Edit, second: Edit
) -> None:
    async with filedb() as session:
        await _shop(Uow(session), *bought_only())

    async def save(edit: Edit) -> bool:
        async with filedb() as session:
            uow = Uow(session)
            await _state(uow)
            try:
                await edit(uow)
                await session.commit()
            except Notice:
                await session.rollback()
                return False
            return True

    assert sorted(await asyncio.gather(save(first), save(second))) == [False, True]
    async with filedb() as session:
        uow = Uow(session)
        share = (await editor.outlook(uow, await uow.reels.prizes.all())).geared["bought"]
        assert share is not None and share <= terms.LIMITS["bought"]


async def test_a_prize_deleted_meanwhile_is_not_edited(filedb: async_sessionmaker) -> None:
    async with filedb() as one, filedb() as two:
        await _shop(Uow(one), on=False)
        prize = await _named(Uow(two), "stars")
        await editor.delete_prize(Uow(one), await _named(Uow(one), "stars"))
        await one.commit()
        for action in (editor.edit_prize, editor.delete_prize):
            with pytest.raises(Notice, match="не найден"):
                await action(Uow(two), prize)
        await two.rollback()


def test_every_refusal_has_room_under_the_keys_of_the_page() -> None:
    """The page says them while a chance is typed: five lines on the lowest screen, some 160 letters
    (tests/bot/reels-editor-late.spec.ts of the game shows one of them there)."""
    said = [text for text in vars(rules).values() if str(text).startswith("Нельзя")]
    assert len(said) > 5 and max(map(len, said)) <= 160


def test_the_hint_of_the_page_tells_of_the_gears_as_they_are() -> None:
    texts = GAME / "src" / "i18n" / "owner" / "ru.ts"
    lines = texts.read_text(encoding="utf-8").replace("\u00a0", " ").splitlines()
    hint = next(line for line in lines if '"editor.hintReelsGears"' in line)
    for said in (
        f"каждого {gears.EVERY}-го прокрута",
        f"{gears.ALL} шестерёнок",
        f"{gears.STEP} %",
    ):
        assert said in hint
    assert f"до {gears.SMALL_STARS} звёзд" in hint
