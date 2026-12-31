from datetime import UTC, timedelta

from shop_bot.repos.uow import Uow
from shop_bot.services import video_delivery, video_dispatch
from shop_bot.services.games import reveal
from shop_bot.services.games.play import play
from shop_bot.services.lifetime import utc_now
from tests.unit.test_games_play import USER, _setup
from tests.unit.video_delivery_fakes import FlakySession, bot_with, deliveries
from tests.video_stock import stock


async def won(maker):
    async with maker() as db:
        uow = Uow(db)
        game_id, tier_id = await _setup(uow, links=0, prizes=((1, 1),))
        await stock(uow, ["https://t.me/c/1234567890/1"])
        await uow.commit()
        result = await play(
            uow, USER, game_id, "reveal-probe-01", utc_now(), tz=UTC, tier_id=tier_id
        )
        return result.order_id


def clock(monkeypatch):
    now = [utc_now()]
    for module in (reveal, video_delivery, video_dispatch):
        monkeypatch.setattr(module, "utc_now", lambda: now[0])
    return now


async def test_dispatch_does_not_spoil_animation_and_owner_can_release(filedb, monkeypatch):
    now = clock(monkeypatch)
    order_id = await won(filedb)
    session = FlakySession()
    now[0] += timedelta(seconds=1)
    assert await video_dispatch.dispatch(bot_with(session), filedb) == 0
    assert not session.attempted
    async with filedb() as db:
        await reveal.release(Uow(db), USER + 1, order_id)
    assert await video_dispatch.dispatch(bot_with(session), filedb) == 0
    async with filedb() as db:
        await reveal.release(Uow(db), USER, order_id)
    assert await video_dispatch.dispatch(bot_with(session), filedb) == 1
    assert len(session.attempted) == 1
    assert (await deliveries(filedb))[0].status == "sent"


async def test_persistent_deadline_delivers_without_page_or_in_memory_event(filedb, monkeypatch):
    now = clock(monkeypatch)
    await won(filedb)
    session = FlakySession()
    now[0] += timedelta(seconds=29)
    assert await video_dispatch.dispatch(bot_with(session), filedb) == 0
    now[0] += timedelta(seconds=2)
    assert await video_dispatch.dispatch(bot_with(session), filedb) == 1
    assert len(session.attempted) == 1
