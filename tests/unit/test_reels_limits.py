"""The caps of the free and won tries of «Барабаны» (services/games/reels/limits.py)."""

import asyncio
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

import pytest

from shop_bot.db.models.games import GamePlay
from shop_bot.db.models.shop import User
from shop_bot.repos.settings import DEFAULTS
from shop_bot.repos.uow import Uow
from shop_bot.services.games.reels import limits
from shop_bot.services.games.reels import spin as spin_module
from tests.reels_setup import NEARLY_SURE, NOW, USER, past, player, prize, run, setup

UTC = ZoneInfo("UTC")
SECOND = timedelta(seconds=1)


@pytest.fixture(autouse=True)
def own_lock(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(spin_module, "buy_lock", asyncio.Lock())


async def _caps(uow: Uow, stars: int = 0, videos: int = 0, tries: int = 0) -> None:
    for name, value in (("week_stars", stars), ("week_videos", videos), ("day_tries", tries)):
        await uow.settings.set(limits.KEYS[name], str(value))
    await uow.commit()


async def _closed(
    uow: Uow, source: str = "free", now: datetime = NOW, tz: ZoneInfo = UTC
) -> list[tuple[str, int]]:
    prizes = await uow.reels.prizes.all()
    shut = await limits.closed(uow, prizes, USER, source, now, tz)
    return [(one.kind, one.amount) for one in shut]


def test_the_caps_start_on() -> None:
    assert [DEFAULTS[key] for key in limits.KEYS.values()] == ["100", "3", "3"]


@pytest.mark.parametrize(
    ("kind", "amount", "is_over"),
    [
        ("stars", 40, False),
        ("stars", 41, True),
        ("videos", 1, False),
        ("videos", 2, True),
        ("tries", 1, False),
        ("tries", 2, True),
        ("discount", 90, False),
        ("empty", 0, False),
    ],
)
def test_the_rule(kind: str, amount: int, is_over: bool) -> None:
    caps, won = limits.Caps(100, 3, 3), limits.Won(60, 2, 2)
    assert limits.over(kind, amount, caps, won) is is_over


def test_nought_is_no_limit() -> None:
    won = limits.Won(10**9, 10**9, 10**9)
    assert not any(limits.over(k, 10**9, limits.Caps(), won) for k in ("stars", "videos", "tries"))


async def test_only_the_game_s_free_and_won_spins_of_the_player_count(uow: Uow) -> None:
    await setup(uow, prize("stars", 1), prize("videos", 1), prize("tries", 1))
    await _caps(uow, 10, 3, 3)
    wheel = await uow.games.game_by_kind("wheel")
    assert wheel is not None
    uow.add(User(id=USER + 1))
    uow.add(
        GamePlay(
            user_id=USER,
            game_id=wheel.id,
            source="free",
            free=True,
            videos_count=50,
            tries_count=50,
            request_id="wheel",
            created_at=NOW,
        )
    )
    for kind in ("stars", "videos", "tries"):
        await past(uow, kind, 50, source="bought")
        await past(uow, kind, 50, source="free", user_id=USER + 1)
    assert await _closed(uow) == []
    await past(uow, "stars", 10, source="free")
    await past(uow, "videos", 3, source="bonus")
    await past(uow, "tries", 2, source="bonus")
    assert await _closed(uow) == [("stars", 1), ("videos", 1)]
    await past(uow, "tries", 1, source="free")
    assert await _closed(uow, "bonus") == [("stars", 1), ("videos", 1), ("tries", 1)]
    assert await _closed(uow, "bought") == []


@pytest.mark.parametrize(("kind", "caps"), [("stars", {"stars": 1}), ("videos", {"videos": 1})])
async def test_the_week_is_the_last_seven_days(uow: Uow, kind: str, caps: dict) -> None:
    await setup(uow, prize(kind, 1))
    await _caps(uow, **caps)
    await past(uow, kind, 1, source="free", at=NOW - timedelta(days=7) - SECOND)
    assert await _closed(uow) == []
    await past(uow, kind, 1, source="free", at=NOW - timedelta(days=7))
    assert await _closed(uow) == [(kind, 1)]


async def test_the_day_of_tries_starts_at_the_shop_s_midnight(uow: Uow) -> None:
    await setup(uow, prize("tries", 1))
    await _caps(uow, tries=1)
    moscow = ZoneInfo("Europe/Moscow")  # its 00:00 is 21:00 UTC the day before
    midnight = datetime(2026, 11, 5, 21, 0)
    await past(uow, "tries", 1, source="free", at=midnight - SECOND)
    assert await _closed(uow, now=NOW, tz=moscow) == []
    await past(uow, "tries", 1, source="free", at=midnight)
    assert await _closed(uow, now=NOW, tz=moscow) == [("tries", 1)]


async def test_a_capped_free_try_spins_onto_the_empty_prize(uow: Uow) -> None:
    sure = prize("stars", 60, weight=NEARLY_SURE, paid_weight=NEARLY_SURE)
    await setup(uow, sure, prize("empty", 0), bonus_tries=1, game_tries=1)
    empty = (await uow.reels.prizes.all())[1]
    empty.weight = empty.paid_weight = 1
    await _caps(uow, stars=100)
    kinds = [(await run(uow, request_id)).kind for request_id in "abc"]
    assert kinds == ["stars", "empty", "stars"]  # free, won (60 + 60 > 100), bought
    user = await player(uow)
    assert (user.bonus_tries, user.game_tries, user.game_stars) == (0, 0, 120)
