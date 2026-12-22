"""The shop's log (repos/log.py) and the report it goes into (services/games/shop_report.py)."""

from datetime import timedelta

from sqlalchemy import select

from shop_bot.db.models.invoices import Invoice
from shop_bot.db.models.play_stats import GameEvent
from shop_bot.db.models.shop import User
from shop_bot.db.models.shop_log import ShopLog
from shop_bot.repos.log import ADMIN
from shop_bot.repos.shop_report import Asked
from shop_bot.repos.uow import Uow
from shop_bot.services.games.shop_report import shop_report
from shop_bot.services.lifetime import utc_now
from shop_bot.services.user_admin import give_tries
from tests.play_stats_setup import add_play, pool

ANNA, BORIS, OWNER = 1, 2, 9


async def _players(uow: Uow) -> None:
    for user in (ANNA, BORIS, OWNER):
        uow.add(User(id=user, first_name=str(user)))
    await uow.flush()


async def _lines(uow: Uow) -> list[tuple[str, int | None, int | None]]:
    await uow.flush()
    rows = await uow.session.scalars(select(ShopLog).order_by(ShopLog.id))
    return [(line.kind, line.user_id, line.value) for line in rows]


async def test_only_a_change_of_the_player_is_told(uow: Uow) -> None:
    await _players(uow)
    for _ in range(2):  # a second «blocked» of the same player says nothing new
        await uow.users.mark_blocked([ANNA, BORIS])
    await uow.users.unblock(ANNA)
    await uow.users.unblock(ANNA)
    await uow.users.touch(BORIS, None, "Борис", None)
    await uow.users.set_banned(ANNA, True)
    await uow.users.set_banned(ANNA, True)
    await give_tries(uow, BORIS, 5)
    assert await _lines(uow) == [
        ("blocked", ANNA, None),
        ("blocked", BORIS, None),
        ("back", ANNA, None),
        ("back", BORIS, None),
        ("banned", ANNA, None),
        ("tries", BORIS, 5),
    ]


async def test_the_owners_numbers_are_told_with_who_and_what(uow: Uow) -> None:
    token = ADMIN.set(OWNER)
    try:
        await uow.settings.set("game_try_price_stars", "30")
        await uow.settings.set("game_try_price_stars", "30")  # the same: no change
        await uow.settings.set("stars_bot_token", "123:secret")  # not a number of the games
        tier = await uow.games.main_tier()
        prize = await uow.games.add_prize(tier.id, 2, 7)
        await uow.games.update_prize(prize.id, weight=9)
        await uow.games.delete_prize(prize.id)
        await uow.wallet.set_sectors([(100, 1), (200, 2)])
        await uow.flush()
    finally:
        ADMIN.reset(token)
    lines = list(await uow.session.scalars(select(ShopLog).order_by(ShopLog.id)))
    assert {line.admin_id for line in lines} == {OWNER} and "secret" not in str(
        [line.data for line in lines]
    )
    assert lines[0].data == {"key": "game_try_price_stars", "old": "25", "new": "30"}
    assert [line.kind for line in lines] == ["setting", "prize", "prize", "prize", "sectors"]
    assert lines[2].data == {"id": prize.id, "weight": 9}
    assert lines[3].data == {"id": prize.id, "gone": True}


async def test_the_report_puts_them_together(uow: Uow) -> None:
    await _players(uow)
    now = utc_now()
    made = [(ANNA, "wheel", "paid", 100), (ANNA, "wheel", "expired", 50), (BORIS, None, "paid", 25)]
    made.append((OWNER, "wheel", "paid", 1000))  # the owner's own check
    for user, origin, status, stars in made:
        row = Invoice(user_id=user, kind="game_stars", method="stars", cents=0, stars=stars)
        row.origin, row.status, row.created_at = origin, status, now - timedelta(hours=1)
        uow.add(row)
    scene = {"what": "stars", "scene": "wheel"}
    at = now - timedelta(hours=1)
    uow.add(GameEvent(user_id=ANNA, name="shop_open", props=scene, created_at=at))
    for user in (ANNA, BORIS):
        uow.add(ShopLog(user_id=user, kind="reminder", data={}, created_at=now - timedelta(days=2)))
    game = await uow.games.game_by_kind("wheel")
    assert game is not None
    config = await uow.play_stats.config("pool", "a", pool())
    await add_play(uow, game.id, ANNA, now - timedelta(days=1, hours=5), config)
    await add_play(
        uow, game.id, BORIS, now - timedelta(hours=5), config
    )  # too late to be its answer
    found = await shop_report(uow, 7, now, {OWNER})
    assert found.invoices == [Asked("wheel", 2, 1, 100), Asked(None, 1, 1, 25)]
    assert (found.opened, found.reminded) == ({"wheel": 1}, (2, 1))
    assert (await shop_report(uow, 1, now, {OWNER})).reminded == (0, 0)
