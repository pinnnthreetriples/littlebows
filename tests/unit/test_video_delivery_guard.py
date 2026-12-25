"""One delivery the bot breaks on never stops the others, and nothing is sent twice because of it."""

from collections.abc import Callable
from datetime import timedelta

import pytest
from aiogram.methods import CopyMessage

from shop_bot.db.models.shop import Order, User
from shop_bot.db.models.video_delivery import VideoDelivery
from shop_bot.repos.orders import OrderRepo
from shop_bot.repos.uow import Uow
from shop_bot.repos.video_delivery import UNKNOWN_OUTCOME, VideoDeliveryRepo
from shop_bot.services import video_delivery, video_dispatch
from shop_bot.services.lifetime import utc_now
from tests.handlers.harness import RecordingSession
from tests.unit.video_delivery_fakes import bot_with, deliveries

BROKEN = 1  # the buyer, the order and the delivery the bot breaks on
POST = "https://t.me/c/1234567890/1"


class Telegram(RecordingSession):
    """Remembers whom a video was asked for; `fail` may raise before it arrives."""

    def __init__(self) -> None:
        super().__init__()
        self.arrived: list[tuple[int, int]] = []
        self.fail: Callable[[int], None] = lambda _message: None

    async def make_request(self, bot, method, timeout=None):
        if isinstance(method, CopyMessage):
            self.fail(method.message_id)
            self.arrived.append((int(method.chat_id), method.message_id))
        return await super().make_request(bot, method, timeout)


@pytest.fixture(autouse=True)
def clock(monkeypatch):
    """A second passes with every look at it: the send rates never hold a video up."""
    moment = [utc_now() + timedelta(minutes=1)]

    def now():
        moment[0] += timedelta(seconds=1)
        return moment[0]

    monkeypatch.setattr(video_delivery, "utc_now", now)
    monkeypatch.setattr(video_dispatch, "utc_now", now)
    return moment


async def _due(maker, orders: list[int]) -> None:
    """A video of each number in `orders`: the order (and its buyer) it belongs to."""
    async with maker() as db:
        for number in sorted(set(orders)):
            db.add(User(id=number))
            db.add(
                Order(
                    id=number,
                    user_id=number,
                    product_name="Video",
                    price_cents=100,
                    total_cents=100,
                    status="delivering",
                    source="video",
                    content=POST,
                )
            )
        for n, number in enumerate(orders, 1):
            url = f"https://t.me/c/1234567890/{n}"
            db.add(
                VideoDelivery(id=n, order_id=number, position=n, url=url, next_attempt_at=utc_now())
            )
        await db.commit()


def _break(monkeypatch, telegram: Telegram, point: str, times: float) -> None:
    """The first delivery raises at `point`, `times` times."""
    left = [times]

    def maybe(number: int) -> None:
        if number == BROKEN and left[0] > 0:
            left[0] -= 1
            raise RuntimeError("a bug")

    if point == "during the request":
        telegram.fail = maybe
        return
    owner, name = {
        "before the claim": (VideoDeliveryRepo, "claim"),
        "after the claim": (OrderRepo, "get"),
        "after Telegram took it": (VideoDeliveryRepo, "finish"),
    }[point]
    real = getattr(owner, name)

    async def broken(self, item_id, *args, **kwargs):
        maybe(item_id)
        return await real(self, item_id, *args, **kwargs)

    monkeypatch.setattr(owner, name, broken)


async def _tick(maker, telegram: Telegram) -> None:
    async with maker() as db:
        await video_delivery.run(Uow(db), bot_with(telegram))


# (where, how often) -> (how many times the broken video came, its state after the three ticks)
ENDS = {
    ("before the claim", 1): (1, "sent"),
    ("before the claim", float("inf")): (0, "pending"),
    ("after the claim", 1): (0, "uncertain"),
    ("after the claim", float("inf")): (0, "uncertain"),
    ("during the request", 1): (0, "uncertain"),
    ("during the request", float("inf")): (0, "uncertain"),
    ("after Telegram took it", 1): (1, "uncertain"),
    ("after Telegram took it", float("inf")): (1, "sending"),
}


@pytest.mark.parametrize(("point", "times"), ENDS)
async def test_the_others_arrive_and_nothing_comes_twice(
    sessionmaker, monkeypatch, clock, point, times
) -> None:
    await _due(sessionmaker, [1, 2, 3])
    telegram = Telegram()
    _break(monkeypatch, telegram, point, times)
    await _tick(sessionmaker, telegram)
    assert {(2, 2), (3, 3)} <= set(telegram.arrived)  # in the same tick
    state = (await deliveries(sessionmaker))[0].status
    assert state == ("pending" if point == "before the claim" else "sending")
    clock[0] += video_delivery.AFTER_A_BUG
    await _tick(sessionmaker, telegram)
    clock[0] += timedelta(minutes=6)  # past the check for a crash
    await _tick(sessionmaker, telegram)
    came, status = ENDS[point, times]
    assert sorted(telegram.arrived) == [(1, 1)] * came + [(2, 2), (3, 3)]
    broken, *others = await deliveries(sessionmaker)
    assert broken.status == status and [d.status for d in others] == ["sent", "sent"]
    assert broken.last_error.startswith(UNKNOWN_OUTCOME) == (status == "uncertain")


async def test_who_asked_for_an_order_gets_its_error_after_its_other_videos(
    sessionmaker, monkeypatch
) -> None:
    await _due(sessionmaker, [1, 1, 1])
    telegram = Telegram()
    _break(monkeypatch, telegram, "during the request", 1)
    async with sessionmaker() as db:
        with pytest.raises(RuntimeError, match="a bug"):
            await video_delivery.run(Uow(db), bot_with(telegram), 1)
    assert telegram.arrived == [(1, 2), (1, 3)]


async def test_the_dispatcher_goes_on_to_the_next_one(sessionmaker, monkeypatch) -> None:
    """It takes one item at a time, the longest due first: the broken one must not stay it."""
    await _due(sessionmaker, [1, 2])
    telegram = Telegram()
    _break(monkeypatch, telegram, "before the claim", float("inf"))
    for _ in range(2):
        await video_dispatch.dispatch(bot_with(telegram), sessionmaker, workers=1)
    assert telegram.arrived == [(2, 2)]


async def test_a_video_that_waits_for_its_time_is_not_moved(sessionmaker, monkeypatch) -> None:
    await _due(sessionmaker, [1])
    later = utc_now() + timedelta(days=1)
    async with sessionmaker() as db:
        (await db.get(VideoDelivery, 1)).next_attempt_at = later
        await db.commit()
    telegram = Telegram()
    _break(monkeypatch, telegram, "before the claim", 1)
    async with sessionmaker() as db:
        with pytest.raises(RuntimeError, match="a bug"):
            await video_delivery.run(Uow(db), bot_with(telegram), item_id=1)
    assert (await deliveries(sessionmaker))[0].next_attempt_at == later
