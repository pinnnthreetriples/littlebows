"""What a play of the wheel or «Сапёр» and a spin of the secret room write down for the statistics
(services/games/record.py)."""

from datetime import UTC, datetime
from random import Random

import pytest
from sqlalchemy import func, select

from shop_bot.db.models.games import GamePlay, GamePrize
from shop_bot.db.models.play_draws import GameConfig, PlayDraw
from shop_bot.db.models.room import RoomSpin
from shop_bot.db.models.shop import User
from shop_bot.repos.uow import Uow
from shop_bot.services.games import first_paid, record, room, stoploss
from shop_bot.services.games.play import PlayResult, play
from shop_bot.services.games.spend import NoTries
from tests.limits_off import limits_off
from tests.video_stock import stock

NOW = datetime(2026, 11, 6, 12, 0)
USER = 91


async def _shop(uow: Uow, *prizes: GamePrize, links: int = 10, **user: int) -> None:
    """A player on whom nothing but the prizes' weights acts: not a newbie, no limits, no gifts."""
    uow.add(User(id=USER, first_name="а", **user))
    await limits_off(uow)
    for scenario in await uow.scenarios.scenarios():
        scenario.enabled = False
    await uow.settings.set("game_streak_bonus_enabled", "0")
    await stock(uow, [f"https://mega.nz/{n}" for n in range(links)])
    tier = await uow.games.main_tier()
    for old in await uow.games.prizes(tier.id):
        await uow.games.delete_prize(old.id)
    for prize in prizes:
        prize.tier_id = tier.id
        uow.add(prize)
    for game in await uow.games.games():
        game.enabled = True
    await uow.commit()


async def _play(uow: Uow, request_id: str, kind: str = "wheel", **kwargs: bool) -> PlayResult:
    game = await uow.games.game_by_kind(kind)
    assert game is not None
    rng = Random(5)  # noqa: S311
    return await play(uow, USER, game.id, request_id, NOW, rng, tz=UTC, **kwargs)


async def _draw(uow: Uow, request_id: str, kind: str = "wheel", **kwargs: bool) -> PlayDraw:
    made = await _play(uow, request_id, kind, **kwargs)
    found = await uow.session.get(PlayDraw, made.play_id, populate_existing=True)
    assert found is not None
    return found


async def _count(uow: Uow, model: type) -> int:
    return int(await uow.session.scalar(select(func.count()).select_from(model)) or 0)


async def test_plays_share_the_settings_until_anything_changes(uow: Uow) -> None:
    video, empty = GamePrize(videos_count=1, weight=3, paid_weight=2), GamePrize(videos_count=0)
    await _shop(uow, video, empty, game_tries=9)
    await uow.wallet.set_sectors([(100, 3), (20, 1)])
    first = await _draw(uow, "a")
    second = await _draw(uow, "b", kind="mines", admin=True)  # the games share the pool
    assert first.config_id == second.config_id and (first.admin, second.admin) == (False, True)
    kept = await uow.session.get(GameConfig, first.config_id)
    assert kept is not None and (kept.kind, kept.data["key_stars"]) == ("pool", 80)
    assert kept.data["prizes"][0] == {
        **{"id": video.id, "videos": 1, "tries": 0, "discount": 0, "coupon": False},
        **{"weight": 3, "paid_weight": 2},
    }
    assert set(kept.data["settings"]) == set(record.POOL_SETTINGS)
    video.weight = 4
    await uow.commit()
    third = await _draw(uow, "c")
    video.weight = 3
    await uow.settings.set("game_try_price_stars", "30")
    await uow.commit()
    fourth = await _draw(uow, "d")
    await uow.settings.set("game_try_price_stars", "25")
    await uow.commit()
    assert len({first.config_id, third.config_id, fourth.config_id}) == 3
    assert (await _draw(uow, "e")).config_id == first.config_id  # put back: the same row
    assert await _count(uow, GameConfig) == 3


async def test_the_weights_are_those_of_the_draw_itself(uow: Uow) -> None:
    one, ten = GamePrize(videos_count=1, weight=10), GamePrize(videos_count=10, weight=7)
    empty, much = GamePrize(videos_count=0, weight=50), GamePrize(videos_count=99, weight=9)
    await _shop(uow, one, ten, empty, much, game_tries=3)
    a, b, c = str(one.id), str(ten.id), str(empty.id)  # the archive cannot pay `much`
    await uow.settings.set("game_week_video_cap", "3")
    await uow.commit()
    assert (await _draw(uow, "free")).weights == {a: 10, b: 0, c: 57}  # the limit
    await uow.settings.set(first_paid.PLAYS, "1")
    await uow.settings.set(first_paid.BOOST, "200")
    await uow.commit()
    boosted = await _draw(uow, "first")
    assert boosted.weights == {a: 20, b: 7, c: 50}
    await uow.settings.set(stoploss.ENABLED, "1")
    await uow.settings.set(stoploss.AT, NOW.isoformat())
    await uow.settings.set(stoploss.FACTOR, "500")
    await uow.commit()
    corrected = await _draw(uow, "corrected")
    assert corrected.weights == {a: 5, b: 4, c: 50}
    await uow.settings.set(stoploss.FACTOR, "1500")  # it moves by itself: no edit of the owner's
    await uow.commit()
    assert (await _draw(uow, "again")).config_id == corrected.config_id


async def test_a_step_of_the_scenario_had_one_prize_to_draw(uow: Uow) -> None:
    ticket, video = GamePrize(videos_count=0, tries_count=1, weight=1), GamePrize(weight=1)
    await _shop(uow, ticket, video)
    scenario = (await uow.scenarios.scenarios())[0]
    scenario.enabled, scenario.steps = True, ["video"]
    await uow.commit()
    assert (await _draw(uow, "a")).weights == {str(ticket.id): 0, str(video.id): 1}


async def test_a_repeat_and_a_refusal_write_nothing_more(uow: Uow) -> None:
    await _shop(uow, GamePrize(videos_count=1))
    first = await _play(uow, "a")
    assert (await _play(uow, "a")).play_id == first.play_id
    with pytest.raises(NoTries):
        await _play(uow, "b")
    assert (await _count(uow, GamePlay), await _count(uow, PlayDraw)) == (1, 1)


async def test_a_play_that_fails_leaves_no_settings_behind(
    uow: Uow, monkeypatch: pytest.MonkeyPatch
) -> None:
    await _shop(uow, GamePrize(videos_count=1))

    async def broken(*_args: object) -> None:
        raise RuntimeError("no")

    monkeypatch.setattr("shop_bot.services.games.play.gift_for", broken)
    with pytest.raises(RuntimeError):
        await _play(uow, "a")
    assert (await _count(uow, GameConfig), await _count(uow, PlayDraw)) == (0, 0)


async def _spin(uow: Uow, request_id: str, **kwargs: bool) -> RoomSpin:
    made = await room.spin(uow, USER, request_id, Random(5), **kwargs)  # noqa: S311
    found = await uow.session.get(RoomSpin, made["spin_id"])
    assert found is not None
    return found


async def test_a_spin_of_the_room_names_its_sectors(uow: Uow) -> None:
    uow.add(User(id=USER, first_name="а", game_keys=9))
    await uow.wallet.set_sectors([(10, 3), (500, 1)])
    await uow.settings.set(room.TOP_DEPOSIT, "0")
    await uow.commit()
    first, second = await _spin(uow, "a"), await _spin(uow, "b", admin=True)
    assert first.config_id == second.config_id and not first.limited
    assert (first.admin, second.admin) == (False, True)
    kept = await uow.session.get(GameConfig, first.config_id)
    assert kept is not None and kept.kind == "room"
    assert kept.data["sectors"] == [[1, 10, 3], [2, 500, 1]]
    assert set(kept.data["settings"]) == {room.TOP_DEPOSIT, room.FREE_CAP}
    await uow.settings.set(room.TOP_DEPOSIT, "100")
    await uow.settings.set(room.FREE_CAP, "100")
    await uow.commit()
    small = await _spin(uow, "c")
    assert small.limited and small.config_id != first.config_id
    assert (await _spin(uow, "c")).id == small.id
    assert (await _count(uow, RoomSpin), await _count(uow, GameConfig)) == (3, 2)
