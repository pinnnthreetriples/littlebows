"""The whole table of «Барабаны» at once (services/games/reels/table.py): chances in units with
«Пусто» as the rest, the same rules as the bot's screens, all of it or nothing, and a dry run that
says what the save would do."""

import asyncio
from collections.abc import Mapping

import pytest
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.reels import ReelPrize
from shop_bot.repos.uow import Uow
from shop_bot.services.errors import Notice
from shop_bot.services.games.policy import BOUGHT
from shop_bot.services.games.reels import editor, table
from shop_bot.services.games.reels.economics import FREE
from shop_bot.services.games.reels.terms import LIMITS, SWITCH
from shop_bot.services.seed_reels import PRIZES
from tests.reels_setup import no_prizes, prize

GEARS = "reels_gears_enabled"
BIG, WEEK, VIDEOS = "reels_big_stars", "reels_week_stars_cap", "reels_week_video_cap"
Wins = dict[int, tuple[int, int]]


async def _wins(uow: Uow) -> Wins:
    return table.wins_of(await uow.reels.prizes.all())


async def _seen(uow: Uow, settings: Mapping[str, int]) -> table.Seen:
    """What a page is drawn from now, for a save that changes these settings."""
    prizes, there = await uow.reels.prizes.all(), await uow.settings.many(table.KEYS)
    old = {key: int(there.get(key, 0)) for key in settings}
    return table.Seen(table.gifts_of(prizes), table.wins_of(prizes), old)


async def _save(uow: Uow, wins: Wins, settings: Mapping[str, int]) -> None:
    """The save of a page drawn a moment ago."""
    await table.save_table(uow, wins, settings, await _seen(uow, settings))


async def _weights(uow: Uow) -> dict[int, tuple[int, int]]:
    await uow.flush()
    return {p.id: (p.weight, p.paid_weight) for p in await uow.reels.prizes.all()}


async def _all(uow: Uow) -> tuple[object, ...]:
    return await _weights(uow), await uow.settings.many(table.KEYS)


async def _id(uow: Uow, kind: str, amount: int) -> int:
    prizes = await uow.reels.prizes.all()
    return next(p.id for p in prizes if (p.kind, p.amount) == (kind, amount))


async def test_a_new_chance_is_taken_from_the_empty_prize_alone(uow: Uow) -> None:
    before, wins = await _weights(uow), await _wins(uow)
    five, empty = await _id(uow, "stars", 5), await _id(uow, "empty", 0)
    free, bought = wins[five]
    await _save(uow, wins | {five: (free + 250, bought - 1)}, {})
    after = await _weights(uow)
    assert {key for key in after if after[key] != before[key]} == {five, empty}
    assert after[five] == (free + 250, bought - 1)
    assert after[empty] == (before[empty][0] - 250, before[empty][1] + 1)
    assert [sum(pair[n] for pair in after.values()) for n in (0, 1)] == [table.UNITS] * 2


async def test_weights_of_any_sum_stay_until_their_side_changes(uow: Uow) -> None:
    await no_prizes(uow)
    uow.session.add_all(
        [prize("empty", 0, 2, 7), prize("stars", 5, 1, 1), prize("coupon", 20, 0, 1)]
    )
    uow.session.add(prize("stars", 900, 0, 1_000_000))
    await uow.settings.set(GEARS, "0")
    await uow.commit()
    prizes = await uow.reels.prizes.all()
    assert list(table.chances(prizes, FREE).values()) == [66_667, 33_333, 0, 0]
    assert list(table.chances(prizes, BOUGHT).values()) == [1, 1, 1, 99_997]  # never shown as none
    before, wins = await _weights(uow), await _wins(uow)
    await _save(uow, wins, {})
    assert await _weights(uow) == before
    empty, five, coupon, big = before
    await _save(uow, wins | {five: (30_000, 1)}, {})
    after = await _weights(uow)
    assert after == {empty: (70_000, 7), five: (30_000, 1), coupon: (0, 1), big: (0, 1_000_000)}


async def test_a_table_with_nothing_drawn_reads_as_empty_spins(uow: Uow) -> None:
    await no_prizes(uow)
    uow.session.add_all([prize("empty", 0, 0, 0), prize("stars", 5, 0, 0)])
    await uow.commit()
    wins = await _wins(uow)
    assert list(wins.values()) == [(0, 0)]
    await _save(uow, dict.fromkeys(wins, (1_000, 0)), {})
    assert list((await _weights(uow)).values()) == [(99_000, 0), (1_000, 0)]


Change = tuple[Mapping[tuple[str, int], tuple[int, int]], Mapping[str, int], str]
REFUSED: list[Change] = [
    ({("stars", 5): (-1, 0)}, {}, "от 0 до 100%"),
    ({("stars", 5): (0, 100_001)}, {}, "от 0 до 100%"),
    ({("stars", 5): (99_000, 0)}, {}, "больше 100%"),
    ({("stars", 100): (30_000, 1_200)}, {}, "[Бб]есплатный.* 25%"),
    ({("stars", 100): (0, 30_000)}, {}, "купленный.* 61%"),
    ({("coupon", 20): (0, 10_000)}, {}, "нужен купон с шансом"),
    ({("discount", 25): (30_000, 0)}, {}, "не реже 35%"),
    ({("tries", 3): (34_000, 0)}, {}, "никогда не кончатся"),
    ({}, {BIG: 100_001}, "от 0 до 100000"),
    ({}, {WEEK: -1}, "от 0 до 100000"),
    ({}, {"game_try_price_stars": 1}, "Такой настройки нет"),
]


@pytest.mark.parametrize(("chances", "settings", "words"), REFUSED)
async def test_a_refusal_writes_nothing_and_the_dry_run_says_the_same(
    uow: Uow, chances: Mapping, settings: Mapping[str, int], words: str
) -> None:
    await editor.set_switch(uow, True)
    before, wins = await _all(uow), await _wins(uow)
    wins |= {await _id(uow, *key): pair for key, pair in chances.items()}
    settings = {"reels_fund_pct": 7, **settings}  # a good change beside the bad one
    told = await table.judge(uow, wins, settings)
    with pytest.raises(Notice, match=words) as refused:
        await _save(uow, wins, settings)
    assert told.refusal == str(refused.value)
    assert await _all(uow) == before


async def test_the_bot_refuses_with_the_same_words(uow: Uow) -> None:
    """One set of rules behind both doors."""
    await editor.set_switch(uow, True)
    wins, coupon = await _wins(uow), await _id(uow, "coupon", 20)
    one = await uow.reels.prizes.get(coupon)
    assert one is not None
    with pytest.raises(Notice) as bots:
        await editor.edit_prize(uow, one, weight=0)
    assert (await table.judge(uow, wins | {coupon: (0, 1)}, {})).refusal == str(bots.value)


@pytest.mark.parametrize("change", ["a prize less", "a prize of another", "the empty one too"])
async def test_the_prizes_must_be_those_that_are_there(uow: Uow, change: str) -> None:
    wins = await _wins(uow)
    if change == "a prize less":
        wins.popitem()
    else:
        wins[await _id(uow, "empty", 0) if change == "the empty one too" else 999] = (0, 0)
    before = await _all(uow)
    with pytest.raises(table.TableChanged, match="изменили в боте"):
        await _save(uow, wins, {})
    with pytest.raises(table.TableChanged, match="изменили в боте"):
        await table.judge(uow, wins, {})
    assert await _all(uow) == before


async def test_without_the_empty_prize_the_wins_must_take_all(uow: Uow) -> None:
    await no_prizes(uow)
    uow.session.add_all([prize("coupon", 20, 1, 1), prize("discount", 25, 1, 1)])
    await uow.commit()
    first, second = await _wins(uow)
    with pytest.raises(Notice, match="нужен приз «Пусто»"):
        await _save(uow, {first: (1, 1), second: (2, 2)}, {})
    pair = {first: (40_000, 50_000), second: (60_000, 50_000)}
    await _save(uow, pair, {})
    assert await _weights(uow) == {first: (40_000, 1), second: (60_000, 1)}


async def test_only_the_end_is_judged_not_the_way_to_it(uow: Uow) -> None:
    """One prize made more frequent and the others rare: the first half alone would be refused."""
    await editor.set_switch(uow, True)
    alone = await _wins(uow) | {await _id(uow, "stars", 100): (0, 7_500)}
    assert "61%" in ((await table.judge(uow, alone, {})).refusal or "")
    both = alone | {await _id(uow, "stars", stars): (0, 0) for stars in (15, 25, 30, 50)}
    assert (await table.judge(uow, both, {})).refusal is None
    await _save(uow, both, {})


async def test_a_too_generous_table_may_come_down_but_not_be_turned_on(uow: Uow) -> None:
    hundred = await _id(uow, "stars", 100)
    one = await uow.reels.prizes.get(hundred)
    assert one is not None
    await uow.settings.set(SWITCH, "1")
    one.paid_weight = 18_000  # as if the price of a try had fallen since
    await uow.commit()
    wins = await _wins(uow)
    down = wins | {hundred: (wins[hundred][0], wins[hundred][1] - 100)}
    verdict = await table.judge(uow, down, {})
    assert verdict.refusal is None and verdict.look is not None
    assert (verdict.look.most[BOUGHT] or 0) > LIMITS[BOUGHT]
    await _save(uow, down, {SWITCH: 0})
    assert "61%" in ((await table.judge(uow, down, {SWITCH: 1})).refusal or "")


async def test_the_gears_and_the_table_change_together(uow: Uow) -> None:
    """The coupon the gears need may go in the very change that turns them off, not without it."""
    await editor.set_switch(uow, True)
    wins, coupon = await _wins(uow), await _id(uow, "coupon", 20)
    none = wins | {coupon: (0, 0)}
    with pytest.raises(Notice, match="купон"):
        await _save(uow, none, {})
    await _save(uow, none, {GEARS: 0, WEEK: 0})
    assert (await uow.settings.get(GEARS), await uow.settings.get(WEEK)) == ("0", "0")
    with pytest.raises(Notice, match="купон"):
        await _save(uow, none, {GEARS: 1})


async def test_the_dry_run_gives_the_figures_of_the_save(uow: Uow) -> None:
    before, wins = await _all(uow), await _wins(uow)
    wins[await _id(uow, "stars", 50)] = (3, 1_500)
    said = await table.judge(uow, wins, {GEARS: 0, BIG: 40})
    assert await _all(uow) == before and not uow.session.dirty and not uow.session.new
    await _save(uow, wins, {GEARS: 0, BIG: 40})
    assert said.look == await editor.outlook(uow, await uow.reels.prizes.all())
    assert said == await table.judge(uow, await _wins(uow), {})
    assert said.look is not None and said.look.most == said.look.plain


async def test_a_new_threshold_of_the_big_prizes_is_judged_with_the_table(uow: Uow) -> None:
    await no_prizes(uow)
    uow.session.add_all([prize("empty", 0, 90, 90), prize("stars", 5, 10, 10)])
    await uow.settings.set(GEARS, "0")
    await uow.commit()
    await editor.set_switch(uow, True)
    wins = await _wins(uow)
    with pytest.raises(Notice, match="некрупный"):
        await _save(uow, wins, {BIG: 5})
    await _save(uow, wins, {BIG: 6})


async def test_the_owner_is_told_of_what_free_tries_can_never_draw(uow: Uow) -> None:
    """By the limits of the draft itself; a prize without a chance needs no word."""
    wins = await _wins(uow)
    five, videos = await _id(uow, "videos", 5), await _id(uow, "stars", 1000)
    wins |= {five: (1, wins[five][1]), videos: (1, wins[videos][1])}
    seen = {p.id: (p.kind, p.amount) for p in await uow.reels.prizes.all()}
    told = (await table.judge(uow, wins, {})).never
    assert {seen[key]: why for key, why in told.items()} == {
        ("videos", 5): "cap",
        ("stars", 1000): "big",
    }
    free = await table.judge(uow, wins, {VIDEOS: 0, BIG: 0, WEEK: 0})
    assert free.never == {} and free.refusal is None


async def test_a_dollar_price_too_low_is_told_and_not_refused(uow: Uow) -> None:
    wins = await _wins(uow)
    assert (await table.judge(uow, wins, {})).dollars is None
    await uow.settings.set("game_try_price_cents", "10")
    verdict = await table.judge(uow, wins, {})
    assert verdict.refusal is None and verdict.look is not None
    # 25 stars at 2 cents are 50 cents: a try for 10 gives back 5 times the share in stars
    assert verdict.dollars == pytest.approx((verdict.look.most[BOUGHT] or 0) * 5)


async def _page(
    both: asyncio.Barrier, maker: async_sessionmaker, kind: str, amount: int, free: int
) -> str | None:
    """One owner's page: it read the table, then saves its change of it."""
    async with maker() as session:
        uow = Uow(session)
        wins, seen = await _wins(uow), await _seen(uow, {})
        key = await _id(uow, kind, amount)
        await both.wait()  # neither saves before the other has read the page
        try:
            await table.save_table(uow, wins | {key: (free, wins[key][1])}, {}, seen)
        except Notice as refused:
            return str(refused)
        await uow.commit()
        return None


async def test_two_saves_at_once_cannot_pass_together(filedb: async_sessionmaker) -> None:
    """Each is within the limit by itself; the second meets the chances the first has written, which
    are not those it was drawn from."""
    async with filedb() as session:
        uow = Uow(session)
        await no_prizes(uow)
        for kind, amount, symbol, length, rows, weight, paid in PRIZES:
            uow.add(
                ReelPrize(
                    kind=kind,
                    amount=amount,
                    symbol=symbol,
                    length=length,
                    rows=rows,
                    weight=weight,
                    paid_weight=paid,
                )
            )
        await uow.settings.set(SWITCH, "1")
        await uow.commit()
    both = asyncio.Barrier(2)
    saves = ((50, 4_000), (100, 2_000))
    said = await asyncio.gather(*(_page(both, filedb, "stars", *save) for save in saves))
    async with filedb() as session:
        uow = Uow(session)
        look = await editor.outlook(uow, await uow.reels.prizes.all())
        assert (look.most[FREE] or 1) <= 0.25
        for n in (0, 1):
            assert sum(pair[n] for pair in (await _weights(uow)).values()) == table.UNITS
    assert said.count(None) == 1 and table.OTHER_CHANCES in said
