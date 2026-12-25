"""What the background job tells the admins and starts: one broken row is passed over, the rows
after it are handled in the same tick, and what was told is not told again."""

from collections.abc import Iterator
from datetime import date, timedelta

import pytest
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.premium import PremiumOffer
from shop_bot.db.models.shop import StarsPayment
from shop_bot.db.models.video_delivery import VideoDelivery
from shop_bot.db.models.videos import VideoLink
from shop_bot.repos.premium import PremiumRepo
from shop_bot.repos.uow import Uow
from shop_bot.services import fulfil, premium_alerts, premium_draft, stars_paid, video_delivery
from shop_bot.services.lifetime import utc_now
from shop_bot.services.notify import who as real_who
from shop_bot.services.repeat import runner, schedule
from tests.handlers.harness import ADMIN_ID
from tests.unit import repeat_helpers as repeats
from tests.unit.premium_shop import hold, invoice, offer, pay
from tests.unit.stars_fakes import CONFIG, archive, recording_bot, sent
from tests.unit.stars_fakes import invoice as video_invoice
from tests.unit.test_premium_strikes import _lapse
from tests.unit.video_delivery_fakes import POSTS

A, B, C = 981, 982, 983


@pytest.fixture(autouse=True)
def forget() -> Iterator[None]:
    stars_paid._unsaved.clear()
    yield
    stars_paid._unsaved.clear()


async def _announce(maker: async_sessionmaker, bot) -> int:
    async with maker() as session:
        return await premium_alerts.announce(Uow(session), bot, CONFIG)


async def _sold(maker: async_sessionmaker, user_id: int, offer_id: int) -> None:
    number = await invoice(maker, user_id, offer_id)
    assert await hold(maker, number) is None
    assert await pay(maker, number) is not None


async def test_what_was_told_is_remembered_when_a_later_sale_breaks(
    sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    offer_id = await offer(sessionmaker, stock=5)
    for user_id in (A, B, C):
        await _sold(sessionmaker, user_id, offer_id)
    real = premium_alerts.buyer

    def buyer(alert) -> str:
        if alert.user_id == B:
            raise RuntimeError("a bug")
        return real(alert)

    monkeypatch.setattr(premium_alerts, "buyer", buyer)
    bot = recording_bot()
    assert await _announce(sessionmaker, bot) == 2
    assert await _announce(sessionmaker, bot) == 0
    told = sent(bot, ADMIN_ID)
    assert ["Buyer 981" in told[0], "Buyer 983" in told[1], len(told)] == [True, True, 2]
    monkeypatch.undo()
    assert await _announce(sessionmaker, bot) == 1  # the broken one is not lost
    assert "Buyer 982" in sent(bot, ADMIN_ID)[-1]


async def test_a_sold_out_text_that_breaks_does_not_stop_the_next_one(
    sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    offers = [await offer(sessionmaker, number=n) for n in (7, 8)]
    for offer_id in offers:
        await _sold(sessionmaker, A, offer_id)
    real = PremiumRepo.sold_count

    async def sold_count(self: PremiumRepo, offer_id: int) -> int:
        if offer_id == offers[0]:
            raise RuntimeError("a bug")
        return await real(self, offer_id)

    monkeypatch.setattr(PremiumRepo, "sold_count", sold_count)
    bot = recording_bot()
    for _ in range(2):
        await _announce(sessionmaker, bot)
    told = sent(bot, ADMIN_ID)
    assert len(told) == 3 and "«Эксклюзив 8» распродан" in told[2]


async def test_a_striker_who_breaks_does_not_stop_the_next_one(
    sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    offer_id = await offer(sessionmaker, stock=5)
    for user_id in (A, B):
        for _ in range(3):
            await _lapse(sessionmaker, offer_id, user_id)
    real = premium_alerts.striker_text

    async def striker_text(found) -> str:
        if found.first_name == f"Buyer {A}":
            raise RuntimeError("a bug")
        return await real(found)

    monkeypatch.setattr(premium_alerts, "striker_text", striker_text)
    bot = recording_bot()
    for _ in range(2):
        await _announce(sessionmaker, bot)
    (told,) = sent(bot, ADMIN_ID)
    assert f"Buyer {B}" in told


async def test_an_order_whose_alert_breaks_waits_for_the_reminder(
    sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    await archive(sessionmaker, POSTS)
    for _ in range(2):
        number = await video_invoice(sessionmaker, status="paid", count=1)
        async with sessionmaker() as session:
            await fulfil.deliver(Uow(session), number)
    async with sessionmaker() as session:
        await session.execute(update(VideoDelivery).values(status="uncertain", last_error="x"))
        await session.commit()
        first, second = await session.scalars(
            select(VideoDelivery.order_id).order_by(VideoDelivery.id)
        )
    real, tried = video_delivery.describe, []

    async def describe(uow: Uow, order_id: int, rows: list[VideoDelivery]):
        tried.append(order_id)
        if order_id == first:
            raise RuntimeError("a bug")
        return await real(uow, order_id, rows)

    monkeypatch.setattr(video_delivery, "describe", describe)
    now = [utc_now()]
    monkeypatch.setattr(video_delivery, "utc_now", lambda: now[0])
    bot = recording_bot()

    async def alert() -> None:
        async with sessionmaker() as session:
            await video_delivery.alert(Uow(session), bot, CONFIG)

    await alert()
    await alert()
    assert tried == [first, second]  # not again every half a minute
    (told,) = sent(bot, ADMIN_ID)
    assert f"заказ №{second}" in told
    now[0] += timedelta(minutes=31)
    await alert()
    assert tried == [first, second, first, second]


async def test_a_video_whose_draft_breaks_does_not_stop_the_next_draft(
    sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    async with sessionmaker() as session:
        for number in (21, 22):
            session.add(
                VideoLink(
                    url=f"https://t.me/c/3333333333/{number}",
                    channel_role="premium",
                    file_id=f"f{number}",
                    file_unique_id=f"u{number}",
                    media_kind="video",
                )
            )
        await session.commit()
    real = premium_draft.parse_post

    def parse_post(url: str):
        if url.endswith("/21"):
            raise RuntimeError("a bug")
        return real(url)

    monkeypatch.setattr(premium_draft, "parse_post", parse_post)
    bot = recording_bot()
    async with sessionmaker() as session:
        assert await premium_draft.backfill(Uow(session), bot, CONFIG) == 1
    async with sessionmaker() as session:
        (draft,) = await session.scalars(select(PremiumOffer))
        assert draft.name == "Премиум-видео №22"
    assert len(sent(bot, ADMIN_ID)) == 1


def _break_who(monkeypatch: pytest.MonkeyPatch) -> None:
    async def who(uow: Uow, user_id: int) -> str:
        if user_id == A:
            raise RuntimeError("a bug")
        return await real_who(uow, user_id)

    monkeypatch.setattr("shop_bot.services.stars_settle.who", who)


async def _settle(maker: async_sessionmaker) -> list[str]:
    bot = recording_bot()
    async with maker() as session:
        await stars_paid.settle_stars(Uow(session), bot, CONFIG)
    return sent(bot, ADMIN_ID)


async def test_an_alert_that_breaks_does_not_stop_the_next_unsaved_payment(
    sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    for charge, payer in (("ch-a", A), ("ch-b", B)):
        stars_paid._unsaved[charge] = stars_paid.Received(charge, payer, "x", "USD", 5)
    _break_who(monkeypatch)
    bare, told = await _settle(sessionmaker)  # the first one is told too, by the payer's id alone
    assert f"покупатель id {A}." in bare and "ch-b" in told and not stars_paid._unsaved


async def test_an_alert_that_breaks_does_not_stop_the_next_unsettled_payment(
    sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    async with sessionmaker() as session:
        for charge, payer in (("ch-a", A), ("ch-b", B)):
            session.add(
                StarsPayment(
                    charge_id=charge, payer_id=payer, payload="x", currency="XTR", total_amount=5
                )
            )
        await session.commit()
    _break_who(monkeypatch)
    bare, told = await _settle(sessionmaker)
    assert f"покупатель id {A}." in bare and "ch-b" in told
    assert await _settle(sessionmaker) == []


async def _two_broadcasts(maker: async_sessionmaker, **fields: object) -> tuple[int, int]:
    await repeats.users(maker, {A: "ru"})
    ids = [await repeats.make(maker, name, title=name, **fields) for name in ("one", "two")]
    for broadcast_id in ids:
        await repeats.switch_on(maker, broadcast_id)
        await repeats.make_due(maker, broadcast_id, utc_now() - timedelta(minutes=1))
    return ids[0], ids[1]


def _break_schedule(monkeypatch: pytest.MonkeyPatch, name: str, bad: int) -> None:
    real = getattr(schedule, name)

    def broken(broadcast, *args):
        if broadcast.id == bad:
            raise RuntimeError("a bug")
        return real(broadcast, *args)

    monkeypatch.setattr(schedule, name, broken)


async def test_a_broadcast_that_breaks_does_not_stop_the_next_one(
    sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    first, _ = await _two_broadcasts(sessionmaker)
    _break_schedule(monkeypatch, "following", first)
    bot = recording_bot()
    assert await repeats.tick(sessionmaker, bot) == 1
    assert await repeats.tick(sessionmaker, bot) == 0
    assert repeats.texts_to(bot, A) == ["two"]


async def test_a_slot_moved_by_another_look_is_not_sent_again_after_a_failure(
    sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    """`kick` sent the second broadcast while the first one failed: its slot is read again."""
    first, second = await _two_broadcasts(sessionmaker)
    bot, real, looked = recording_bot(), runner._claim, []

    async def claim(uow, bot_, maker, config, broadcast, slot):
        if broadcast.id == first and not looked:
            looked.append(first)
            await repeats.make_due(maker, second, utc_now() + timedelta(hours=1))
            raise RuntimeError("a bug")
        return await real(uow, bot_, maker, config, broadcast, slot)

    monkeypatch.setattr(runner, "_claim", claim)
    assert await repeats.tick(sessionmaker, bot) == 0
    assert repeats.texts_to(bot, A) == []


async def test_a_last_day_that_breaks_stops_neither_the_next_one_nor_the_sends(
    sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    first, second = await _two_broadcasts(sessionmaker)
    async with sessionmaker() as session:
        broadcast = await Uow(session).repeat.get(second)
        assert broadcast is not None
        broadcast.until_date = date(2020, 1, 1)
        await session.commit()
    _break_schedule(monkeypatch, "finished", first)
    bot = recording_bot()
    assert await repeats.tick(sessionmaker, bot) == 1
    assert not (await repeats.row(sessionmaker, second)).enabled
    assert repeats.texts_to(bot, A) == ["one"]
    (told,) = sent(bot, ADMIN_ID)
    assert "«two»" in told
