"""What each kind of prize of «Барабаны» gives (services/games/reels/givers.py)."""

import asyncio

import pytest
from sqlalchemy import select

from shop_bot.db.models.discounts import WonDiscount
from shop_bot.db.models.room import StarMove, TryKeyMove
from shop_bot.repos.uow import Uow
from shop_bot.services.games import deck
from shop_bot.services.games.hold import HOLD_TIMEOUT
from shop_bot.services.games.reels import spin as spin_module
from shop_bot.services.games.reels.grid import lines
from tests.reels_setup import NOW, USER, count, player, prize, run, setup, written


@pytest.fixture(autouse=True)
def own_lock(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(spin_module, "buy_lock", asyncio.Lock())


async def test_stars_over_100000_are_stars_to_take_out_with_one_ledger_row(uow: Uow) -> None:
    await setup(uow, prize("stars", 250_000))
    result = await run(uow, "a")
    assert (result.kind, result.amount, result.held) == ("stars", 250_000, False)
    assert [line.length for line in lines(result.grid)] == [3]
    user = await player(uow)
    assert (user.game_stars, user.game_stars_out) == (250_000, 250_000)
    moves = list(await uow.session.scalars(select(StarMove)))
    assert [(m.kind, m.amount, m.ref) for m in moves] == [("reelwin", 250_000, result.play_id)]


async def test_videos_are_held_and_the_sold_ones_give_keys(uow: Uow) -> None:
    await setup(uow, prize("videos", 3))
    result = await run(uow, "a")
    assert result.held
    play = await uow.games.play_by_id(result.play_id)
    assert play is not None and (play.videos_count, play.held_at) == (3, NOW)
    order = await uow.orders.get(play.order_id or 0)
    assert order is not None and order.status == "pending"
    cards = await uow.deck.cards(order.id)
    answer, settled = await deck.choose(uow, USER, play.id, [cards[0][0].id], NOW)
    assert settled and answer == {"keys": 1, "sold": 1, "kept": 2}
    assert (await player(uow)).game_keys == 1
    again = await run(uow, "a")
    assert again.replayed and not again.held


async def test_a_replay_of_a_deck_is_held_until_its_time(uow: Uow) -> None:
    await setup(uow, prize("videos", 2))
    await run(uow, "a")
    assert (await run(uow, "a")).held
    assert not (await run(uow, "a", now=NOW + HOLD_TIMEOUT)).held


@pytest.mark.parametrize(("source", "column"), [("free", "bonus_tries"), ("bought", "game_tries")])
async def test_won_tries_follow_the_try_spent(uow: Uow, source: str, column: str) -> None:
    await setup(uow, prize("tries", 2), game_tries=1 if source == "bought" else 0)
    if source == "bought":
        first = await run(uow, "free")  # the free try wins two won ones
        await uow.users.take_try(USER, "bonus", kind="play")
        await uow.users.take_try(USER, "bonus", kind="play")
        await uow.commit()
        assert first.source == "free"
    before = getattr(await player(uow), column)
    result = await run(uow, "a")
    assert result.source == source
    spent = 1 if source == "bought" else 0
    assert getattr(await player(uow), column) == before - spent + 2
    play = await uow.games.play_by_id(result.play_id)
    assert play is not None and play.tries_count == 2
    # the ledger tells the spin's try and its prize by the play
    stmt = select(TryKeyMove).where(TryKeyMove.ref == result.play_id).order_by(TryKeyMove.id)
    rows = [(move.what, move.amount, move.kind) for move in await uow.session.scalars(stmt)]
    taken = [("bought", -1, "play")] if source == "bought" else []
    assert rows == [*taken, ("bought" if source == "bought" else "bonus", 2, "prize")]


async def test_a_discount_gives_three_chests(uow: Uow) -> None:
    await setup(uow, prize("discount", 50))
    await uow.settings.set("video_price_tries", "4")
    await uow.commit()
    result = await run(uow, "a")
    play = await uow.games.play_by_id(result.play_id)
    assert play is not None and (play.discount_pct, play.coupon) == (50, False)
    chests = await uow.sale.of_play(play.id)
    assert chests is not None
    assert (chests.percent, chests.price_tries, chests.unit_tries) == (50, 4, 2)
    assert await count(uow, WonDiscount) == 0


async def test_a_discount_without_chests_is_the_coupon(uow: Uow) -> None:
    await setup(uow, prize("discount", 30), links=2)
    await uow.settings.set("video_price_stars", "100")
    await uow.commit()
    result = await run(uow, "a")
    play = await uow.games.play_by_id(result.play_id)
    assert play is not None and (play.discount_pct, play.coupon) == (30, True)
    assert await uow.sale.of_play(play.id) is None
    assert await count(uow, WonDiscount) == 1


async def test_a_coupon_never_opens_the_chests(uow: Uow) -> None:
    await setup(uow, prize("coupon", 30))
    await uow.settings.set("video_price_stars", "100")
    await uow.commit()
    result = await run(uow, "a")
    play = await uow.games.play_by_id(result.play_id)
    assert play is not None and (play.discount_pct, play.coupon) == (30, True)
    assert await uow.sale.of_play(play.id) is None
    won = await uow.session.scalar(select(WonDiscount))
    assert won is not None and (won.percent, won.play_id) == (30, play.id)


async def test_an_empty_prize_gives_nothing_and_shows_no_line(uow: Uow) -> None:
    await setup(uow, prize("empty", 0))
    result = await run(uow, "a")
    assert (result.kind, result.held, lines(result.grid)) == ("empty", False, [])
    assert await written(uow) == (1, 1, 0, 0)


async def test_stars_that_are_not_credited_undo_the_spin(
    uow: Uow, monkeypatch: pytest.MonkeyPatch
) -> None:
    await setup(uow, prize("stars", 5), game_tries=1)

    async def nothing(*_: object, **__: object) -> None:
        return None

    monkeypatch.setattr(uow.wallet, "change", nothing)
    with pytest.raises(RuntimeError):
        await run(uow, "a")
    assert await written(uow) == (0, 0, 0, 0)
