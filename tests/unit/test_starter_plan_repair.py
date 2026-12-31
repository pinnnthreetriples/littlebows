from types import SimpleNamespace

import pytest
from sqlalchemy import func, select

from shop_bot.db.models.video_starter import VideoStarterItem, VideoStarterPlan
from shop_bot.handlers.admin.video_starter import change_count, save_order
from shop_bot.repos.uow import Uow
from shop_bot.repos.video_starter import COUNT
from shop_bot.services.checkout import open_invoice
from shop_bot.services.errors import Notice
from shop_bot.services.fulfil import deliver, mark_paid
from shop_bot.services.user_admin import give_videos
from shop_bot.services.video_starter import capacity, pick
from tests.unit.stars_fakes import CONFIG, recording_bot
from tests.unit.starter_fakes import BUYER, ORDINARY, STARTER, setup

pytestmark = pytest.mark.usefixtures("fixed_starter_draw")


async def items(session):
    return list(await session.scalars(select(VideoStarterItem).order_by(VideoStarterItem.position)))


async def open_then_pay_broken(maker):
    """Open the real invoice while valid, then reproduce the pre-fix settings race at payment."""
    await setup(maker)
    async with maker() as session:
        uow = Uow(session)
        await uow.users.touch(BUYER, None, "Buyer", None)
        invoice = await open_invoice(uow, CONFIG, BUYER, "video", 1, "stars", recording_bot())
        assert invoice.status == "pending"
        invoice_id = invoice.id
        await uow.settings.set(COUNT, "6")
        await uow.video_starter.set_sequence((await uow.video_starter.sequence())[:5])
        await uow.commit()
        assert await mark_paid(uow, invoice_id)
        await uow.commit()
        plan = await session.get(VideoStarterPlan, BUYER)
        assert (plan.target_count, plan.next_position) == (6, 0)
        assert await items(session) == []
        return invoice_id


async def test_previously_open_invoice_recovers_original_n_from_fixed_current_order(filedb):
    invoice_id = await open_then_pay_broken(filedb)
    async with filedb() as session:
        uow = Uow(session)
        with pytest.raises(Notice):
            await deliver(uow, invoice_id)
        assert (await uow.invoices.get(invoice_id)).status == "paid"
        context = SimpleNamespace(uow=uow, bot=None)
        await save_order(context, "4,6,2,5,1,3")
        await change_count(context, 2)
        await uow.commit()
        # Availability previews the replacement but does not mutate the persisted empty plan.
        assert await capacity(uow, BUYER) == 14
        assert await items(session) == []
        result = await deliver(uow, invoice_id)
        assert (await uow.orders.get(result.order_id)).content == STARTER[-1]
        plan = await session.get(VideoStarterPlan, BUYER)
        assert (plan.target_count, plan.next_position) == (6, 1)
        snapshot = [row.link_id for row in await items(session)]
        assert snapshot == [v.id for v in await uow.video_starter.resolve(STARTER[::-1])]
        gift = await give_videos(uow, BUYER, 1)
        await uow.commit()
        assert gift.content == STARTER[-2]
        assert (await session.get(VideoStarterPlan, BUYER)).next_position == 2
        assert await deliver(uow, invoice_id) is None


@pytest.mark.parametrize("damage", ["incomplete", "unverified", "inactive", "duplicate"])
async def test_repair_requires_entire_original_n_to_be_valid(filedb, damage):
    invoice_id = await open_then_pay_broken(filedb)
    async with filedb() as session:
        uow = Uow(session)
        links = await uow.video_starter.resolve(STARTER)
        await uow.video_starter.set_sequence(links[:5] if damage == "incomplete" else links)
        if damage == "unverified":
            links[-1].file_id = None
        elif damage == "inactive":
            links[-1].active = False
        elif damage == "duplicate":
            links[-1].file_unique_id = links[0].file_unique_id
        await uow.commit()
        assert await capacity(uow, BUYER) == 0
        with pytest.raises(Notice):
            await deliver(uow, invoice_id)
        plan = await session.get(VideoStarterPlan, BUYER)
        assert (plan.target_count, plan.next_position) == (6, 0)
        assert await items(session) == []
        assert (await uow.invoices.get(invoice_id)).status == "paid"


@pytest.mark.parametrize("kind", ["historical", "complete", "partial", "started_empty"])
async def test_recovery_never_rewrites_historical_correct_partial_or_started_plans(filedb, kind):
    await setup(filedb)
    async with filedb() as session:
        uow = Uow(session)
        await uow.users.touch(BUYER, None, "Buyer", None)
        links = await uow.video_starter.sequence()
        plan = VideoStarterPlan(
            user_id=BUYER,
            target_count=0 if kind == "historical" else 6,
            next_position=1 if kind == "started_empty" else 0,
        )
        uow.add(plan)
        await uow.flush()
        original = links if kind == "complete" else links[:5] if kind == "partial" else []
        original_ids = [link.id for link in original]
        for n, link in enumerate(original):
            uow.add(VideoStarterItem(user_id=BUYER, position=n, link_id=link.id))
        await uow.video_starter.set_sequence(links[::-1])
        await uow.commit()
        if kind in ("partial", "started_empty"):
            with pytest.raises(Notice):
                await pick(uow, BUYER, 1)
            await uow.rollback()
        else:
            selected = await pick(uow, BUYER, 1)
            assert selected[0].url in (STARTER[:1] if kind == "complete" else ORDINARY)
            assert selected[0].starter_only == (kind == "complete")
            await uow.commit()
        assert [row.link_id for row in await items(session)] == original_ids
        assert await session.scalar(select(func.count()).select_from(VideoStarterPlan)) == 1
