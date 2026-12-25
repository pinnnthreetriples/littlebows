"""The ledger of keys and tries: every change of a balance has one row, and a balance is the sum of
its rows, whatever the player does (`filedb`: the production engine, foreign keys checked)."""

import asyncio
from datetime import UTC, timedelta

import pytest
from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.games import GamePlay
from shop_bot.db.models.room import BONUS, BOUGHT, KEY, TRY_KEY_KINDS, TryKeyMove
from shop_bot.db.models.shop import User
from shop_bot.repos.uow import Uow
from shop_bot.services import web_guests
from shop_bot.services.errors import Notice
from shop_bot.services.games import chests, deck, room
from shop_bot.services.games.play import PlayResult, play
from shop_bot.services.games.room import NoKeys
from shop_bot.services.games.spend import NoTries
from shop_bot.services.user_admin import give_tries
from shop_bot.services.web_guests import Merged
from tests.unit.starter_game_fakes import reset_locks
from tests.unit.test_games_play import NOW, USER, _rng, _setup
from tests.unit.test_stars_refund_wallet import _make_invoice, _pay, _refund

Row = tuple[str, int, str, int | None]
TWO_VIDEOS, ONE_VIDEO, A_TRY = (2, 0), (1, 0), (0, 1)


@pytest.fixture(autouse=True)
def own_locks(monkeypatch: pytest.MonkeyPatch) -> None:
    reset_locks(monkeypatch)


async def _rows(maker: async_sessionmaker, user_id: int = USER) -> list[Row]:
    """The player's rows, the oldest first; every balance of everybody is the sum of its rows."""
    async with maker() as session:
        assert await Uow(session).wallet.try_key_moves.off_ledger() == []
        stmt = select(TryKeyMove).where(TryKeyMove.user_id == user_id).order_by(TryKeyMove.id)
        return [(m.what, m.amount, m.kind, m.ref) for m in await session.scalars(stmt)]


async def _balances(maker: async_sessionmaker, user_id: int = USER) -> tuple[int, int, int]:
    async with maker() as session:
        user = await session.get(User, user_id)
        assert user is not None
        return user.game_keys, user.game_tries, user.bonus_tries


async def _game(maker: async_sessionmaker) -> int:
    async with maker() as session:
        game_id, _ = await _setup(Uow(session))
        return game_id


async def _prize(uow: Uow, videos: int, tries: int) -> None:
    """The pool gives nothing but this (a pool with no prize of videos is closed)."""
    tier = await uow.games.main_tier()
    for old in await uow.games.prizes(tier.id):
        await uow.games.delete_prize(old.id)
    await uow.games.add_prize(tier.id, 1, 1)
    await uow.games.add_prize(tier.id, videos, 1_000_000, tries_count=tries)
    await uow.commit()


async def _play(
    maker: async_sessionmaker, game_id: int, request: str, prize: tuple[int, int]
) -> PlayResult:
    async with maker() as session:
        uow = Uow(session)
        await _prize(uow, *prize)
        return await play(uow, USER, game_id, request, NOW, _rng(), tz=UTC, deck=True)


async def _sell_deck(maker: async_sessionmaker, play_id: int) -> None:
    async with maker() as session:
        uow = Uow(session)
        won = await uow.games.play_by_id(play_id)
        assert won is not None and won.order_id is not None
        cards = [issue.id for issue, _ in await uow.deck.cards(won.order_id)]
        await deck.choose(uow, USER, play_id, cards, NOW)


async def _sell_chests(maker: async_sessionmaker, play_id: int) -> None:
    async with maker() as session:
        await chests.choose(Uow(session), USER, play_id, "sell", None, None, NOW)


async def _spin(maker: async_sessionmaker, request: str) -> int:
    async with maker() as session:
        return (await room.spin(Uow(session), USER, request))["spin_id"]


async def _days_before(maker: async_sessionmaker, game_id: int, count: int) -> None:
    """Free plays on each of the `count` days before NOW's."""
    async with maker() as session:
        for n in range(1, count + 1):
            day = (NOW - timedelta(days=n)).date().isoformat()
            row = {"user_id": USER, "game_id": game_id, "day": day, "request_id": f"before-{n}"}
            session.add(GamePlay(free=True, **row))
        await session.commit()


async def _merge_guest(maker: async_sessionmaker, bonus: int) -> int:
    """A guest with 1 key, 3 bought and `bonus` won tries moves into USER."""
    async with maker() as session:
        uow = Uow(session)
        guest_id = await web_guests.new_guest(uow)
        await uow.wallet.add_keys(guest_id, 1, kind="deck")
        await uow.users.add_tries(guest_id, 3, bonus=False, kind="buy")
        if bonus:
            await uow.users.add_tries(guest_id, bonus, bonus=True, kind="prize")
        await uow.commit()
        assert await web_guests.merge(uow, guest_id, USER) is Merged.MOVED
        await uow.commit()
        return guest_id


async def test_a_life_of_a_player_leaves_every_kind_of_row(filedb: async_sessionmaker) -> None:
    game_id = await _game(filedb)
    await _days_before(filedb, game_id, 2)  # today is the third day in a row: a try
    invoice = await _make_invoice(filedb, USER, "game_tries", 5, 125)
    await _pay(filedb, invoice, "ch", 125, payer=USER)
    async with filedb() as session:
        await give_tries(Uow(session), USER, 1)
        await session.commit()
    free = await _play(filedb, game_id, "free", TWO_VIDEOS)
    await _sell_deck(filedb, free.play_id)
    won = [await _play(filedb, game_id, f"bonus-{n}", A_TRY) for n in range(2)]
    async with filedb() as session:  # the won tries are spent before the bought ones
        uow = Uow(session)
        while await uow.users.take_try(USER, BONUS, kind="play"):
            pass
        await uow.commit()
    bought = await _play(filedb, game_id, "bought", A_TRY)
    one = await _play(filedb, game_id, "one", ONE_VIDEO)
    await _sell_chests(filedb, one.play_id)
    spin = await _spin(filedb, "spin-1")
    await _refund(filedb, invoice, "ch", 125)
    await _merge_guest(filedb, bonus=2)

    rows = await _rows(filedb)
    assert rows == [
        (BOUGHT, 5, "buy", invoice),
        (BONUS, 1, "admin", None),
        (BONUS, 1, "streak", free.play_id),
        (KEY, 2, "deck", free.play_id),
        (BONUS, -1, "play", won[0].play_id),
        (BONUS, 1, "prize", won[0].play_id),
        (BONUS, -1, "play", won[1].play_id),
        (BONUS, 1, "prize", won[1].play_id),
        (BONUS, -1, "play", None),
        (BONUS, -1, "play", None),
        (BOUGHT, -1, "play", bought.play_id),
        (BOUGHT, 1, "prize", bought.play_id),
        (BOUGHT, -1, "play", one.play_id),
        (KEY, 1, "chest", one.play_id),
        (KEY, -1, "room", spin),
        (BOUGHT, -4, "refund", invoice),
        (KEY, 1, "deck", None),
        (BOUGHT, 3, "buy", None),
        (BONUS, 2, "prize", None),
        (BONUS, -2, "guest", None),
    ]
    assert await _balances(filedb) == (3, 3, 0)
    # «opening» is the migration's; the two others: test_try_key_moves_spent.py
    others = {"opening", "stars", "video"}
    assert {kind for _, _, kind, _ in rows} == {*TRY_KEY_KINDS} - others


@pytest.mark.parametrize(("days", "what"), [(3, BONUS), (5, BONUS), (7, KEY)])
async def test_the_gift_of_the_streak_names_its_play(
    filedb: async_sessionmaker, days: int, what: str
) -> None:
    game_id = await _game(filedb)
    await _days_before(filedb, game_id, days - 1)
    result = await _play(filedb, game_id, "today", TWO_VIDEOS)
    assert await _rows(filedb) == [(what, 1, "streak", result.play_id)]


async def test_a_guest_of_a_player_who_never_played_brings_all(filedb: async_sessionmaker) -> None:
    await _game(filedb)
    guest_id = await _merge_guest(filedb, bonus=2)
    assert await _balances(filedb) == (1, 3, 2)
    assert [row[:3] for row in await _rows(filedb)] == [
        (KEY, 1, "deck"),
        (BOUGHT, 3, "buy"),
        (BONUS, 2, "prize"),
    ]
    assert await _rows(filedb, guest_id) == []


async def test_a_guest_without_won_tries_leaves_no_row_of_zero(filedb: async_sessionmaker) -> None:
    game_id = await _game(filedb)
    await _days_before(filedb, game_id, 1)
    await _merge_guest(filedb, bonus=0)
    assert [kind for _, _, kind, _ in await _rows(filedb)] == ["deck", "buy"]


async def test_a_repeated_request_writes_nothing_more(filedb: async_sessionmaker) -> None:
    game_id = await _game(filedb)
    async with filedb() as session:
        await give_tries(Uow(session), USER, 5)
        await session.commit()
    for _ in range(2):
        await _play(filedb, game_id, "free", TWO_VIDEOS)
        two = await _play(filedb, game_id, "two", TWO_VIDEOS)
        await _sell_deck(filedb, two.play_id)
        one = await _play(filedb, game_id, "one", ONE_VIDEO)
        await _sell_chests(filedb, one.play_id)
        spin = await _spin(filedb, "spin-1")
    assert await _rows(filedb) == [
        (BONUS, 5, "admin", None),
        (BONUS, -1, "play", two.play_id),
        (KEY, 2, "deck", two.play_id),
        (BONUS, -1, "play", one.play_id),
        (KEY, 1, "chest", one.play_id),
        (KEY, -1, "room", spin),
    ]


async def test_with_nothing_to_spend_nothing_is_written(filedb: async_sessionmaker) -> None:
    game_id = await _game(filedb)
    await _play(filedb, game_id, "free", TWO_VIDEOS)
    with pytest.raises(NoTries):
        await _play(filedb, game_id, "no-try", TWO_VIDEOS)
    with pytest.raises(NoKeys):
        await _spin(filedb, "no-key")
    async with filedb() as session:
        uow = Uow(session)
        assert await uow.users.take_try(USER, kind="play") is None
        assert await uow.wallet.take_key(USER, kind="room") is None
        assert await uow.users.clawback_tries(USER, 3, 1) == (0, 3)
        await uow.wallet.add_keys(404, 1, kind="deck")  # nobody: no balance, no row
        await uow.users.add_tries(404, 1, bonus=True, kind="admin")
        await uow.commit()
    assert await _rows(filedb) == [] and await _rows(filedb, 404) == []


async def test_two_plays_on_the_last_try_write_one_row(filedb: async_sessionmaker) -> None:
    game_id = await _game(filedb)
    await _play(filedb, game_id, "free", TWO_VIDEOS)
    async with filedb() as session:
        await give_tries(Uow(session), USER, 1)
        await session.commit()

    async def one(request: str) -> int | None:
        async with filedb() as session:
            try:
                made = await play(Uow(session), USER, game_id, request, NOW, _rng(), tz=UTC)
            except NoTries:
                return None
            return made.play_id

    made = [play_id for play_id in await asyncio.gather(one("a"), one("b")) if play_id]
    assert len(made) == 1
    assert await _rows(filedb) == [(BONUS, 1, "admin", None), (BONUS, -1, "play", made[0])]


async def test_two_spins_on_the_last_key_write_one_row(filedb: async_sessionmaker) -> None:
    await _game(filedb)
    async with filedb() as session:
        await Uow(session).wallet.add_keys(USER, 1, kind="deck", ref=7)
        await session.commit()

    async def one(request: str) -> int | None:
        try:
            return await _spin(filedb, request)
        except Notice:
            return None

    made = [spin for spin in await asyncio.gather(one("a"), one("b")) if spin]
    assert len(made) == 1
    assert await _rows(filedb) == [(KEY, 1, "deck", 7), (KEY, -1, "room", made[0])]


async def test_a_failed_play_leaves_neither_a_change_nor_a_row(
    filedb: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    game_id = await _game(filedb)
    await _play(filedb, game_id, "free", TWO_VIDEOS)
    async with filedb() as session:
        await give_tries(Uow(session), USER, 1)
        await session.commit()

    async def broken(*_args: object) -> None:
        raise RuntimeError

    monkeypatch.setattr(chests, "hold", broken)  # the try is taken by then
    with pytest.raises(RuntimeError):
        await _play(filedb, game_id, "fails", ONE_VIDEO)
    assert await _balances(filedb) == (0, 0, 1)
    assert await _rows(filedb) == [(BONUS, 1, "admin", None)]
