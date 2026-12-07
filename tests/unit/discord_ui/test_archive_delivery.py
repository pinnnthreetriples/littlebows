"""Paid Discord videos: the delivery queue, the failures, and «Мой архив»."""

from datetime import timedelta

import pytest
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.videos import VideoIssue
from shop_bot.discord_ui.reply import Notice
from shop_bot.discord_ui.screens import screen_for
from shop_bot.repos.uow import Uow
from shop_bot.services import discord_video
from shop_bot.services.discord_archive import jump_url
from shop_bot.services.errors import Notice as Refusal
from shop_bot.services.games.deliver import send_prize
from shop_bot.services.goods import goods_screen
from shop_bot.services.i18n import t
from shop_bot.services.lifetime import utc_now
from shop_bot.services.messenger import RetryLater, SendFailed, Unreachable
from shop_bot.services.user_admin import give_videos
from tests.unit.discord_ui.archive_fakes import (
    CHANNEL,
    DC,
    GUILD,
    OTHER_DC,
    Recorder,
    buyer,
    delivery,
    discord_stock,
    paid_order,
    run_delivery,
)
from tests.unit.discord_ui.pay_fakes import FakeSender
from tests.unit.stars_fakes import recording_bot


async def test_a_paid_video_is_forwarded_and_marked_sent(sessionmaker: async_sessionmaker) -> None:
    order_id = await paid_order(sessionmaker)
    row = await delivery(sessionmaker)
    assert row.media_kind == "discord" and row.url == jump_url(GUILD, CHANNEL, 5)
    fake = Recorder()
    discord_video.set_sender(fake)
    await run_delivery(sessionmaker, order_id)
    assert fake.calls == [(DC, CHANNEL, 5)]
    row = await delivery(sessionmaker)
    assert (row.status, row.sent_message_id) == ("sent", 4242)


@pytest.mark.parametrize(
    ("error", "status", "later"),
    [
        (RetryLater(120), "pending", True),
        (Unreachable("DMs closed"), "pending", False),  # parked until they write: no retries
        (SendFailed("boom"), "pending", True),
        (discord_video.AmbiguousSend("timeout"), "pending", True),  # repeated once by itself
    ],
)
async def test_a_failed_discord_send_is_retried_or_held(
    sessionmaker: async_sessionmaker, error: Exception, status: str, later: bool
) -> None:
    order_id = await paid_order(sessionmaker)
    discord_video.set_sender(Recorder(error))
    await run_delivery(sessionmaker, order_id)
    row = await delivery(sessionmaker)
    assert row.status == status and row.sent_message_id is None and row.last_error
    if later:
        assert row.next_attempt_at > utc_now() + timedelta(seconds=20)


async def test_without_a_discord_client_the_video_waits(sessionmaker: async_sessionmaker) -> None:
    order_id = await paid_order(sessionmaker)
    await run_delivery(sessionmaker, order_id)
    assert (await delivery(sessionmaker)).status == "pending"


# --- «Мой архив»: send again --------------------------------------------------------------------


async def test_archive_send_resends_only_the_buyers_own_video(
    sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    order_id = await paid_order(sessionmaker)
    fake = Recorder()
    discord_video.set_sender(fake)
    await run_delivery(sessionmaker, order_id)
    await buyer(sessionmaker, OTHER_DC)
    async with sessionmaker() as session:
        issue_id = await session.scalar(select(VideoIssue.id))
        assert issue_id is not None
    monkeypatch.setattr(discord_video, "utc_now", lambda: utc_now() + timedelta(minutes=5))
    async with sessionmaker() as session:
        uow = Uow(session)
        with pytest.raises(Refusal):  # somebody else's video
            await discord_video.deliver_issue_to_discord(uow, OTHER_DC, issue_id)
        with pytest.raises(Refusal):  # no such video
            await discord_video.deliver_issue_to_discord(uow, DC, issue_id + 100)
        assert len(fake.calls) == 1
        answer = await discord_video.deliver_issue_to_discord(uow, DC, issue_id)
        assert answer == t(discord_video.SENT) and len(fake.calls) == 2
        async with sessionmaker() as other:
            assert await other.scalar(select(func.count()).select_from(VideoIssue)) == 1


async def test_archive_send_view_answers_with_a_notice(
    sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    order_id = await paid_order(sessionmaker)
    discord_video.set_sender(Recorder())
    await run_delivery(sessionmaker, order_id)
    monkeypatch.setattr(discord_video, "utc_now", lambda: utc_now() + timedelta(minutes=5))
    async with sessionmaker() as session:
        issue_id = await session.scalar(select(VideoIssue.id))
        assert issue_id is not None
        uow = Uow(session)
        user = await uow.discord_users.get(DC)
        assert user is not None
        sent = await screen_for(uow, ("sys", "archive_video", issue_id), user)
        assert sent == Notice(t(discord_video.SENT))
        discord_video.set_sender(Recorder(Unreachable("closed")))
        failed = await screen_for(uow, ("sys", "archive_video", issue_id), user)
        assert isinstance(failed, Notice) and failed != sent


async def test_the_buyers_screen_does_not_show_the_private_message_link(
    sessionmaker: async_sessionmaker,
) -> None:
    order_id = await paid_order(sessionmaker)
    discord_video.set_sender(Recorder())
    async with sessionmaker() as session:
        uow = Uow(session)
        order = await uow.orders.get(order_id)
        assert order is not None
        screen = await goods_screen(uow, recording_bot(), order, "video_bought", "Заказ", False)
    assert "discord.com" not in screen.text and "в чате" in screen.text


async def test_an_admin_gift_of_videos_reaches_a_discord_user(
    sessionmaker: async_sessionmaker, sender: FakeSender
) -> None:
    await discord_stock(sessionmaker)
    await buyer(sessionmaker)
    fake = Recorder()
    discord_video.set_sender(fake)
    async with sessionmaker() as session:
        uow = Uow(session)
        order = await give_videos(uow, DC, 1)
        await uow.commit()
        order_id = order.id
    await send_prize(recording_bot(), sessionmaker, order_id)
    assert fake.calls == [(DC, CHANNEL, 1)]
    assert (await delivery(sessionmaker)).status == "sent"
