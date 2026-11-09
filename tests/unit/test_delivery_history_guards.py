import pytest
from sqlalchemy import func, select, update

from shop_bot.db.models.video_delivery import VideoDelivery
from shop_bot.db.models.videos import VideoIssue
from shop_bot.repos.uow import Uow
from shop_bot.repos.video_history import UNKNOWN_OUTCOME
from shop_bot.services.lifetime import utc_now
from tests.unit.video_delivery_fakes import deliveries, queued


async def merged_positions(maker, sibling_status, sibling_error=""):
    _, order_id = await queued(maker, count=2)
    first, second = await deliveries(maker)
    async with maker() as db:
        # Asset canonicalization can map two old order positions to the same retained link.
        await db.execute(
            update(VideoDelivery).where(VideoDelivery.id == second.id).values(link_id=first.link_id)
        )
        await db.execute(
            update(VideoIssue).where(VideoIssue.order_id == order_id).values(link_id=first.link_id)
        )
        await db.execute(
            update(VideoDelivery)
            .where(VideoDelivery.id == first.id)
            .values(status=sibling_status, last_error=sibling_error)
        )
        await db.commit()
    return order_id, second.id


async def issue_count(maker):
    async with maker() as db:
        return await db.scalar(select(func.count()).select_from(VideoIssue))


@pytest.mark.parametrize(
    "sibling_status,error",
    [
        ("sent", ""),
        ("sending", ""),
        ("uncertain", "response lost"),
        ("pending", UNKNOWN_OUTCOME + "response lost"),
    ],
)
async def test_cancel_keeps_merged_asset_history_for_possible_sibling_receipt(
    filedb, sibling_status, error
):
    order_id, _ = await merged_positions(filedb, sibling_status, error)
    async with filedb() as db:
        uow = Uow(db)
        await uow.deliveries.cancel(order_id)
        await uow.commit()
    assert await issue_count(filedb) == 2


@pytest.mark.parametrize(
    "sibling_status,error",
    [
        ("sent", ""),
        ("sending", ""),
        ("uncertain", "response lost"),
        ("pending", UNKNOWN_OUTCOME + "response lost"),
    ],
)
async def test_finish_keeps_merged_asset_history_for_possible_sibling_receipt(
    filedb, sibling_status, error
):
    order_id, item_id = await merged_positions(filedb, sibling_status, error)
    async with filedb() as db:
        uow = Uow(db)
        assert await uow.deliveries.claim(item_id, utc_now(), "owner")
        await uow.deliveries.cancel(order_id)
        await uow.deliveries.finish(item_id, "owner", proven_unsent=True, status="pending")
        await uow.commit()
    assert (await deliveries(filedb))[1].status == "cancelled"
    assert await issue_count(filedb) == 2


async def test_cancel_releases_merged_asset_if_every_position_was_definitely_unsent(filedb):
    order_id, _ = await merged_positions(filedb, "pending")
    async with filedb() as db:
        uow = Uow(db)
        await uow.deliveries.cancel(order_id)
        await uow.commit()
    assert await issue_count(filedb) == 0


@pytest.mark.parametrize("cached", [False, True])
async def test_manual_retry_preserves_possible_receipt_when_later_refunded(filedb, cached):
    _, order_id = await queued(filedb, count=1)
    item = (await deliveries(filedb))[0]
    async with filedb() as db:
        await db.execute(
            update(VideoDelivery).values(
                status="uncertain",
                file_id="cached" if cached else None,
                last_error=UNKNOWN_OUTCOME + "response lost" if cached else "response lost",
            )
        )
        uow = Uow(db)
        assert await uow.deliveries.resolve(item.id, "pending", utc_now())
        await uow.commit()
    assert (await deliveries(filedb))[0].last_error.startswith(UNKNOWN_OUTCOME)
    async with filedb() as db:
        uow = Uow(db)
        await uow.deliveries.cancel(order_id)
        await uow.commit()
    assert await issue_count(filedb) == 1
