"""A guest of the site moving into a Telegram account that used the free try of the same game on the
same day: the guest's play comes along with all it won, as when the account played another game."""

from datetime import UTC, timedelta
from typing import Any

import pytest
from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.games import GamePlay
from shop_bot.db.models.shop import Order, User
from shop_bot.db.models.videos import VideoIssue
from shop_bot.repos.span import Span
from shop_bot.repos.uow import Uow
from shop_bot.services import web_guests
from shop_bot.services.games import chests, deck, sale, streak
from shop_bot.services.games.daily import day_of
from shop_bot.services.games.play import play
from shop_bot.services.games.spend import NoTries
from shop_bot.services.games.view import last_play_json
from shop_bot.services.lifetime import utc_now
from shop_bot.services.web_guests import Merged
from tests.limits_off import limits_off
from tests.unit.stars_fakes import CONFIG, recording_bot
from tests.unit.starter_game_fakes import reset_locks
from tests.unit.test_games_roll import seeded
from tests.video_stock import stock

TG = 777
NOW = utc_now() - timedelta(hours=1)  # every hold made now is over for the background job
STARS = 1000  # the account's own, to buy with
GIFT = 10  # stars, the streak's first day
UNIT = 2  # a video of the sale chests: 3 tries less 30%

DISCOUNT, ONE_VIDEO = {"discount_pct": 30}, {"videos_count": 1}
TWO_VIDEOS, A_TRY = {"videos_count": 2}, {"tries_count": 1}

# Both ways the account may have played today: the guest's game (its play has the same key), another.
both_ways = pytest.mark.parametrize("game", ["wheel", "mines"])


@pytest.fixture(autouse=True)
def own_locks(monkeypatch: pytest.MonkeyPatch) -> None:
    reset_locks(monkeypatch)


def _day(ago: int = 0) -> str:
    return day_of(NOW - timedelta(days=ago))


async def _free(uow: Uow, user_id: int, kind: str = "wheel", ago: int = 0) -> None:
    """A free play that won nothing, `ago` days ago."""
    game = await uow.games.game_by_kind(kind)
    assert game is not None
    at = NOW - timedelta(days=ago, minutes=5)
    name = f"{user_id}-{kind}-{ago}"
    row = {"user_id": user_id, "game_id": game.id, "day": _day(ago), "created_at": at}
    uow.add(GamePlay(free=True, request_id=name, **row))
    await uow.flush()


async def _guest(uow: Uow) -> int:
    guest_id = await web_guests.new_guest(uow)
    if await uow.users.get(TG) is None:
        uow.add(User(id=TG, first_name="Таня", game_stars=STARS))
    await uow.flush()
    return guest_id


async def _merge(uow: Uow, guest_id: int) -> None:
    await uow.commit()
    assert await web_guests.merge(uow, guest_id, TG) is Merged.MOVED
    await uow.commit()
    assert (await uow.session.execute(text("PRAGMA foreign_key_check"))).all() == []


async def _won(uow: Uow, game: str, prize: dict[str, int], held: bool = True) -> int:
    """The guest wins `prize` on the wheel, the account has played `game` today, the guest moves:
    the id of the guest's play."""
    await limits_off(uow)
    await stock(uow, [f"https://mega.nz/{n}" for n in range(1, 11)])
    tier = await uow.games.main_tier()
    for old in await uow.games.prizes(tier.id):
        await uow.games.delete_prize(old.id)
    await uow.games.add_prize(tier.id, 1, 1)  # a pool with no prize of videos is closed
    await uow.games.add_prize(tier.id, weight=1_000_000, **{"videos_count": 0} | prize)
    guest_id = await _guest(uow)
    await _free(uow, TG, game)
    await uow.commit()
    wheel = await uow.games.game_by_kind("wheel")
    assert wheel is not None
    won = await play(uow, guest_id, wheel.id, "guest-request", NOW, seeded(11), tz=UTC, deck=held)
    await _merge(uow, guest_id)
    return won.play_id


async def _page(uow: Uow, play_id: int) -> dict[str, Any]:
    """The play as the Mini App of the Telegram account opens it."""
    body = await last_play_json(uow, TG, NOW, new_game=True)
    assert body is not None and body["play_id"] == play_id and body["free"] is True
    # The window of the daily streak: its first day, with the gift.
    assert (body["streak_days"], body["streak_gift"]) == (1, {"kind": "stars", "amount": GIFT})
    return body


async def _has(uow: Uow) -> tuple[int, int, list[str], int]:
    """The account's stars, keys, the states of its orders, its videos; nobody else has any."""
    session = uow.session
    user = await session.get(User, TG, populate_existing=True)
    assert user is not None
    orders = (await session.execute(select(Order.user_id, Order.status).order_by(Order.id))).all()
    issues = list(await session.scalars(select(VideoIssue.user_id)))
    assert {TG} >= {owner for owner, _ in orders} | set(issues)
    return user.game_stars, user.game_keys, [status for _, status in orders], len(issues)


@both_ways
async def test_the_sale_chests_can_be_bought(migrated: async_sessionmaker, game: str) -> None:
    async with migrated() as session:
        uow = Uow(session)
        play_id = await _won(uow, game, DISCOUNT)
        assert (await _page(uow, play_id))["sale"]["state"] == "held"
        user = await uow.users.get(TG)
        assert user is not None
        user.game_tries = 10
        before = user.tries_balance

        _, sent = await sale.choose(uow, TG, play_id, "one", [1], UNIT, NOW)
        assert sent is not None
        await sale.choose(uow, TG, play_id, "skip", [], None, NOW)

        assert await _has(uow) == (STARS + GIFT, 0, ["cancelled", "delivered"], 1)
        user = await uow.users.get(TG)
        assert user is not None and user.tries_balance == before - UNIT


@both_ways
async def test_the_sale_chests_nobody_opens_go_back(
    migrated: async_sessionmaker, game: str
) -> None:
    async with migrated() as session:
        uow = Uow(session)
        await _won(uow, game, DISCOUNT)

        await sale.expire(uow, utc_now())

        assert await _has(uow) == (STARS + GIFT, 0, ["cancelled"], 0)


@both_ways
async def test_the_three_chests_are_sold_for_one_key(
    migrated: async_sessionmaker, game: str
) -> None:
    async with migrated() as session:
        uow = Uow(session)
        play_id = await _won(uow, game, ONE_VIDEO)
        assert (await _page(uow, play_id))["chests"]["count"] == 3

        for _ in range(2):  # a second tap gives nothing more
            await chests.choose(uow, TG, play_id, "sell", [], None, NOW)

        assert await _has(uow) == (STARS + GIFT, 1, ["cancelled"], 0)


@both_ways
@pytest.mark.parametrize(("prize", "videos"), [(ONE_VIDEO, 1), (TWO_VIDEOS, 2)])
async def test_a_choice_nobody_makes_gives_what_was_won(
    migrated: async_sessionmaker, game: str, prize: dict[str, int], videos: int
) -> None:
    async with migrated() as session:
        uow = Uow(session)
        await _won(uow, game, prize)

        await deck.settle_expired(uow, recording_bot(), migrated, CONFIG)

        assert await _has(uow) == (STARS + GIFT, 0, ["delivered"], videos)


@both_ways
async def test_a_card_of_the_deck_is_sold(migrated: async_sessionmaker, game: str) -> None:
    async with migrated() as session:
        uow = Uow(session)
        play_id = await _won(uow, game, TWO_VIDEOS)
        cards = (await _page(uow, play_id))["cards"]
        assert len(cards) == 2

        await deck.choose(uow, TG, play_id, [cards[0]["id"]], NOW)

        assert await _has(uow) == (STARS + GIFT, 1, ["delivered"], 1)


@both_ways
@pytest.mark.parametrize(("prize", "videos"), [(TWO_VIDEOS, 2), (A_TRY, 0)])
async def test_what_was_given_at_once_is_in_the_history(
    migrated: async_sessionmaker, game: str, prize: dict[str, int], videos: int
) -> None:
    async with migrated() as session:
        uow = Uow(session)
        play_id = await _won(uow, game, prize, held=False)
        body = await _page(uow, play_id)

        assert (body["videos"], body["won_tries"]) == (videos, prize.get("tries_count", 0))
        assert body["tries"] == 0  # a won try is not for an account that has played
        assert await _has(uow) == (STARS + GIFT, 0, ["delivered"] if videos else [], videos)
        assert [won.id for won in await uow.games.wins(TG, None, 10)] == [play_id]


@both_ways
async def test_the_day_is_used_once_and_every_play_is_counted(
    migrated: async_sessionmaker, game: str
) -> None:
    async with migrated() as session:
        uow = Uow(session)
        await _won(uow, game, A_TRY)
        wheel = await uow.games.game_by_kind("wheel")
        assert wheel is not None
        wheel_id = wheel.id  # a refused play rolls back and expires the loaded rows

        with pytest.raises(NoTries):
            await play(uow, TG, wheel_id, "one more", NOW, tz=UTC)

        assert await uow.game_streak.free_days(TG) == [_day()]
        assert await uow.game_streak.recent_days(_day(7)) == {TG: {_day()}}
        assert await uow.stats.plays(Span()) == (2, 0)
        assert sum(found.free_plays for found in (await uow.games.stats()).values()) == 2
        assert await uow.game_limits.watched_plays(NOW - timedelta(days=1), wheel_id) == (
            (2, 0) if game == "wheel" else (1, 0)
        )
        assert await uow.users.luck_reminder_due(_day(), 10) == []


async def test_the_days_only_the_guest_played_still_count(migrated: async_sessionmaker) -> None:
    async with migrated() as session:
        uow = Uow(session)
        await uow.settings.set("game_streak_bonus_enabled", "1")
        guest_id = await _guest(uow)
        for user_id, days in ((TG, (1, 3)), (guest_id, (0, 1, 2))):
            for ago in days:
                await _free(uow, user_id, ago=ago)

        await _merge(uow, guest_id)

        assert await uow.games.has_free_play(TG, _day())  # today's try is the guest's
        assert await uow.game_streak.free_days(TG) == [_day(ago) for ago in range(4)]
        assert await streak.gift_for(uow, TG, _day(-1)) == streak.ROUND[4]
        assert await uow.stats.plays(Span()) == (5, 0)


async def test_two_guests_with_the_same_free_try_both_keep_it(
    migrated: async_sessionmaker,
) -> None:
    async with migrated() as session:
        uow = Uow(session)
        guests = [await _guest(uow) for _ in range(2)]
        for user_id in (TG, *guests):
            await _free(uow, user_id)

        for guest_id in guests:
            await _merge(uow, guest_id)

        rows = await session.execute(select(GamePlay.user_id, GamePlay.free, GamePlay.day))
        assert sorted(rows.all(), key=str) == [
            (TG, True, _day()),
            (TG, True, None),
            (TG, True, None),
        ]
