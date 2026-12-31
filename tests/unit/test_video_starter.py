import asyncio

import pytest
from sqlalchemy import func, select, update

from shop_bot.db.models.shop import Order
from shop_bot.db.models.video_starter import VideoStarterPlan
from shop_bot.db.models.videos import VideoIssue, VideoLink
from shop_bot.repos.uow import Uow
from shop_bot.repos.video_starter import COUNT, ENABLED
from shop_bot.services import videos
from shop_bot.services.channel_posts import ChannelVideo
from shop_bot.services.errors import Notice
from shop_bot.services.fulfil import deliver, mark_paid
from shop_bot.services.purchases import quote_for
from tests.unit.starter_fakes import BUYER, ORDINARY, STARTER, buy, paid, setup
from tests.video_stock import delivered, stock

pytestmark = pytest.mark.usefixtures("fixed_starter_draw")


async def test_bulk_order_crosses_the_boundary_and_starter_never_enters_random_pool(sessionmaker):
    await setup(sessionmaker)
    links = await buy(sessionmaker, count=7)
    assert links[:5] == STARTER[:5]
    assert len(set(links)) == 7
    assert set(links[5:]) <= set(ORDINARY)
    await delivered(sessionmaker, BUYER)
    assert set(await buy(sessionmaker, count=8)) == set(ORDINARY)
    await delivered(sessionmaker, BUYER)
    async with sessionmaker() as session:
        uow = Uow(session)
        assert await uow.videos.count() == 8
        assert {v.url for v in await uow.videos.pick(BUYER, 8)} == set(ORDINARY)


async def test_split_purchases_continue_the_same_sequence_after_reopening_database(sessionmaker):
    await setup(sessionmaker)
    assert await buy(sessionmaker) == STARTER[:1]
    assert await buy(sessionmaker, count=2) == STARTER[1:3]
    assert await buy(sessionmaker, count=2) == STARTER[3:5]
    assert set(await buy(sessionmaker)) <= set(ORDINARY)


@pytest.mark.parametrize(("old_count", "new_count"), [(5, 2), (2, 6)])
async def test_count_and_order_changes_only_affect_new_buyers(sessionmaker, old_count, new_count):
    await setup(sessionmaker, count=old_count)
    assert await buy(sessionmaker) == STARTER[:1]
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.settings.set(COUNT, str(new_count))
        await uow.video_starter.set_sequence(await uow.video_starter.resolve(STARTER[::-1]))
        await uow.commit()
    old = await buy(sessionmaker, count=old_count)
    assert old[: old_count - 1] == STARTER[1:old_count]
    assert old[-1] in ORDINARY
    assert await buy(sessionmaker, user_id=2002, count=new_count) == STARTER[::-1][:new_count]


async def test_disabling_does_not_change_started_plans_or_enroll_existing_customers(sessionmaker):
    await setup(sessionmaker, count=2)
    await buy(sessionmaker)
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.settings.set(ENABLED, "0")
        await uow.commit()
    assert await buy(sessionmaker) == STARTER[1:2]
    assert set(await buy(sessionmaker, user_id=2002)) <= set(ORDINARY)
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.settings.set(ENABLED, "1")
        await uow.commit()
    assert set(await buy(sessionmaker, user_id=2002)) <= set(ORDINARY)
    assert await buy(sessionmaker, user_id=3003) == STARTER[:1]


async def test_preexisting_paid_orders_and_game_wins_both_skip_starter(sessionmaker):
    await setup(sessionmaker)
    async with sessionmaker() as session:
        uow = Uow(session)
        for uid in (2002, 3003):
            await uow.users.touch(uid, None, "Old", None)
            order = await uow.orders.add(
                Order(
                    user_id=uid,
                    product_name="Video",
                    price_cents=0,
                    total_cents=0,
                    source="video" if uid == 2002 else "game",
                    status="delivered",
                    content=ORDINARY[0],
                )
            )
            await uow.videos.issue(uid, order.id, await uow.video_starter.resolve([ORDINARY[0]]))
        await uow.commit()
    assert set(await buy(sessionmaker, user_id=2002)) <= set(ORDINARY)
    assert set(await buy(sessionmaker, user_id=3003)) <= set(ORDINARY)


async def test_only_starter_stock_can_be_bought_and_quote_does_not_freeze_a_plan(sessionmaker):
    await setup(sessionmaker, count=5, ordinary=0)
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.users.touch(BUYER, None, "Buyer", None)
        assert (await quote_for(uow, BUYER, "video", 5)).item == 5
        with pytest.raises(Notice, match="Выбери меньшее количество"):
            await quote_for(uow, BUYER, "video", 6)
        assert await session.scalar(select(func.count()).select_from(VideoStarterPlan)) == 0
    assert await buy(sessionmaker, count=5) == STARTER[:5]
    async with sessionmaker() as session:
        with pytest.raises(Notice, match="нет в наличии"):
            await quote_for(Uow(session), BUYER, "video", 1)


async def test_missing_slot_never_falls_back_to_random_and_paid_retry_is_atomic(sessionmaker):
    await setup(sessionmaker)
    await buy(sessionmaker)
    invoice_id = await paid(sessionmaker, count=4)
    async with sessionmaker() as session:
        uow = Uow(session)
        link = (await uow.video_starter.resolve([STARTER[2]]))[0]
        link.active = False
        await uow.commit()
        with pytest.raises(Notice, match="доступно 3 видео"):
            await deliver(uow, invoice_id)
        assert (await uow.invoices.get(invoice_id)).status == "paid"
        assert (await session.get(VideoStarterPlan, BUYER)).next_position == 1
        await session.execute(
            update(VideoLink).where(VideoLink.url == STARTER[2]).values(active=True)
        )
        await uow.commit()
        result = await deliver(uow, invoice_id)
        assert (await uow.orders.get(result.order_id)).content.splitlines() == STARTER[1:5]
        assert await deliver(uow, invoice_id) is None
        assert (await session.get(VideoStarterPlan, BUYER)).next_position == 5


async def test_concurrent_paid_orders_reserve_distinct_successive_slots(filedb, monkeypatch):
    class IndependentProcessLock:
        async def __aenter__(self):
            return None

        async def __aexit__(self, *args):
            return False

    # Remove the process-local lock: SQLite must serialize the two reservations itself.
    monkeypatch.setattr(videos, "buy_lock", IndependentProcessLock())
    await setup(filedb)
    ids = [await paid(filedb) for _ in range(2)]

    async def allocate(invoice_id):
        async with filedb() as session:
            uow = Uow(session)
            result = await deliver(uow, invoice_id)
            return (await uow.orders.get(result.order_id)).content

    assert set(await asyncio.gather(*(allocate(i) for i in ids))) == set(STARTER[:2])
    async with filedb() as session:
        assert (await session.get(VideoStarterPlan, BUYER)).next_position == 2
        assert await session.scalar(select(func.count()).select_from(VideoIssue)) == 2


async def test_identical_media_stays_isolated_when_posted_to_main_channel(sessionmaker):
    await setup(sessionmaker)
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.videos.capture(
            ChannelVideo(-1001111111111, 99, None, "new-id", "unique3", "video")
        )
        await uow.commit()
        assert await uow.videos.count() == 8
        sequence = await uow.video_starter.sequence()
        assert sequence[0].starter_only
        assert sequence[0].file_id == "new-id"
        assert set(v.url for v in await uow.videos.pick(BUYER, 8)) == set(ORDINARY)


async def test_duplicate_payment_does_not_advance_a_second_slot(filedb):
    await setup(filedb)
    invoice_id = await paid(filedb)

    async def allocate():
        async with filedb() as session:
            return await deliver(Uow(session), invoice_id)

    results = await asyncio.gather(allocate(), allocate())
    assert sum(result is not None for result in results) == 1
    async with filedb() as session:
        assert (await session.get(VideoStarterPlan, BUYER)).next_position == 1
        assert await session.scalar(select(func.count()).select_from(VideoIssue)) == 1


async def test_second_channel_is_captured_while_disabled_without_joining_regular_stock(
    sessionmaker,
):
    from aiogram import Bot

    from shop_bot.handlers.channel import on_channel_post
    from tests.handlers.harness import TEST_TOKEN, RecordingSession
    from tests.unit.stars_fakes import CONFIG
    from tests.unit.test_channel_capture import _make_msg

    await setup(sessionmaker)
    bot = Bot(TEST_TOKEN, session=RecordingSession())
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.settings.set(ENABLED, "0")
        await uow.commit()
        await on_channel_post(_make_msg(-1005555555555, 99), uow, bot, CONFIG)
        assert len(await uow.video_starter.inventory()) == 7
        assert await uow.videos.count() == 8
        assert len(await uow.video_starter.sequence()) == 6


async def test_first_payment_freezes_the_offer_before_delayed_fulfilment(sessionmaker):
    await setup(sessionmaker, ordinary=0)
    invoice_id = await paid(sessionmaker, count=6)
    async with sessionmaker() as session:
        uow = Uow(session)
        invoice = await uow.invoices.get(invoice_id)
        invoice.status = "pending"
        await uow.commit()
        assert await mark_paid(uow, invoice_id)
        await uow.commit()
        plan = await session.get(VideoStarterPlan, BUYER)
        assert (plan.target_count, plan.next_position) == (5, 0)
        await uow.settings.set(COUNT, "2")
        await uow.video_starter.set_sequence(await uow.video_starter.resolve(STARTER[::-1]))
        await uow.commit()
        with pytest.raises(Notice):
            await deliver(uow, invoice_id)
        await stock(uow, ORDINARY[:1])
        await uow.commit()
        result = await deliver(uow, invoice_id)
        order = await uow.orders.get(result.order_id)
        assert order.content.splitlines() == STARTER[:5] + ORDINARY[:1]


async def test_payment_while_disabled_does_not_enroll_after_enable_before_delivery(sessionmaker):
    await setup(sessionmaker)
    invoice_id = await paid(sessionmaker)
    async with sessionmaker() as session:
        uow = Uow(session)
        invoice = await uow.invoices.get(invoice_id)
        invoice.status = "pending"
        await uow.settings.set(ENABLED, "0")
        await uow.commit()
        assert await mark_paid(uow, invoice_id)
        await uow.commit()
        await uow.settings.set(ENABLED, "1")
        await uow.commit()
        result = await deliver(uow, invoice_id)
        assert (await uow.orders.get(result.order_id)).content in ORDINARY
