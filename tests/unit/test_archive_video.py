import asyncio

import pytest
from aiogram.exceptions import TelegramBadRequest, TelegramNetworkError
from aiogram.methods import CopyMessage, SendDocument, SendVideo
from sqlalchemy import func, select, text

from shop_bot.db.models.shop import Order
from shop_bot.db.models.video_delivery import VideoDelivery
from shop_bot.db.models.videos import VideoIssue, VideoLink
from shop_bot.repos import video_archive
from shop_bot.repos.uow import Uow
from shop_bot.services import archive_video
from shop_bot.services.errors import Notice
from shop_bot.services.lifetime import utc_now
from tests.unit.video_delivery_fakes import FlakySession, bot_with
from tests.unit.video_note_expect import MANAGER, NOTE, buttons

USER = 1001
OTHER = 1002
POST = "https://t.me/c/1234567890/42"


async def _receipt(uow, *, status="delivered", sent=False, file_id="catalog-file", kind="video"):
    await uow.users.touch(USER, None, "Buyer", None)
    link = VideoLink(url=POST, file_id=file_id, media_kind=kind)
    order = Order(
        user_id=USER,
        product_name="Video",
        price_cents=100,
        total_cents=100,
        status=status,
        content=POST,
        source="video",
    )
    uow.add(link)
    uow.add(order)
    await uow.flush()
    issue = VideoIssue(user_id=USER, link_id=link.id, order_id=order.id)
    uow.add(issue)
    if sent:
        uow.add(
            VideoDelivery(
                order_id=order.id,
                position=0,
                link_id=link.id,
                url=POST,
                file_id="purchased-file" if file_id else None,
                media_kind=kind,
                status="sent",
                attempts=3,
                sent_message_id=71,
                slot_message_id=71,
            )
        )
    await uow.commit()
    return issue, link, order


@pytest.mark.parametrize(
    ("status", "sent", "visible"),
    [
        ("delivered", False, True),
        ("done", False, True),
        ("delivering", True, True),
        ("delivering", False, False),
        ("pending", False, False),
        ("cancelled", False, False),
        ("cancelled", True, True),  # Preserve the existing received-history policy.
    ],
)
async def test_archive_uses_the_same_received_policy_as_history(uow, status, sent, visible):
    issue, _, _ = await _receipt(uow, status=status, sent=sent)
    found = await video_archive.items(uow.session, USER)
    assert [row.issue_id for row in found] == ([issue.id] if visible else [])
    assert (await video_archive.owned(uow.session, USER, issue.id) is not None) is visible
    assert await video_archive.items(uow.session, OTHER) == []
    assert await video_archive.owned(uow.session, OTHER, issue.id) is None
    assert await uow.videos.issued_count(USER) == int(visible)


async def test_snapshot_survives_catalog_edits_and_soft_removal(uow):
    issue, link, _ = await _receipt(uow, sent=True)
    link.url = "https://t.me/c/9999999999/99"
    link.file_id, link.media_kind, link.active = "replacement-file", "document", False
    await uow.commit()
    found = await video_archive.owned(uow.session, USER, issue.id)
    assert found is not None
    assert (found.url, found.file_id, found.media_kind) == (POST, "purchased-file", "video")
    assert (await video_archive.items(uow.session, USER))[0] == found


async def test_manual_issue_and_legacy_external_link_are_retained(uow):
    issue, link, _ = await _receipt(uow)
    issue.order_id = None
    link.url, link.file_id = "https://mega.nz/file/bought", None
    await uow.commit()
    found = await video_archive.owned(uow.session, USER, issue.id)
    assert found is not None and found.url == link.url
    assert (await video_archive.items(uow.session, USER))[0] == found


@pytest.mark.parametrize(
    ("kind", "method_type"), [("video", SendVideo), ("document", SendDocument)]
)
async def test_replay_sends_the_purchased_file_without_changing_delivery(uow, kind, method_type):
    issue, _, order = await _receipt(uow, sent=True, kind=kind)
    delivery = (await uow.session.scalars(select(VideoDelivery))).one()
    before = {column.name: getattr(delivery, column.name) for column in delivery.__table__.columns}
    session = FlakySession()
    await archive_video.send(uow, bot_with(session), USER, issue.id)
    assert len(session.calls) == 1
    call = session.calls[0]
    assert isinstance(call, method_type)
    assert call.chat_id == USER and call.protect_content is True
    assert getattr(call, kind) == "purchased-file"
    assert call.caption == NOTE and buttons(call.reply_markup) == [MANAGER]
    await uow.refresh(delivery)
    assert {
        column.name: getattr(delivery, column.name) for column in delivery.__table__.columns
    } == before
    assert order.status == "delivered" and order.content == POST
    assert await uow.session.scalar(select(func.count()).select_from(VideoIssue)) == 1
    assert await uow.session.scalar(select(func.count()).select_from(Order)) == 1


async def test_uncached_post_is_copied_without_channel_caption_or_buttons(uow):
    issue, _, _ = await _receipt(uow, sent=True, file_id=None)
    session = FlakySession()
    await archive_video.send(uow, bot_with(session), USER, issue.id)
    copy = session.calls[0]
    assert isinstance(copy, CopyMessage)
    assert (copy.chat_id, copy.from_chat_id, copy.message_id) == (USER, -1001234567890, 42)
    assert copy.protect_content is True
    assert copy.caption == NOTE and copy.caption_entities == [] and copy.parse_mode is None
    assert buttons(copy.reply_markup) == [MANAGER]  # the shop's own button, none of the post's


@pytest.mark.parametrize("issue_id", [0, -1, 99999, 2**63, 10**100])
async def test_unknown_issue_never_calls_telegram(uow, issue_id):
    await _receipt(uow)
    session = FlakySession()
    with pytest.raises(Notice, match="Этот товар больше недоступен"):
        await archive_video.send(uow, bot_with(session), USER, issue_id)
    assert session.calls == []


async def test_other_owner_and_not_yet_delivered_video_are_denied(uow):
    issue, _, _ = await _receipt(uow, status="delivering")
    session = FlakySession()
    for user_id in (USER, OTHER):
        with pytest.raises(Notice, match="Этот товар больше недоступен"):
            await archive_video.send(uow, bot_with(session), user_id, issue.id)
    assert session.calls == []


@pytest.mark.parametrize("url", ["https://mega.nz/file/legacy", "https://t.me/+invite"])
async def test_non_media_sources_never_become_channel_links_or_network_requests(uow, url):
    issue, link, _ = await _receipt(uow, file_id=None)
    link.url = url
    await uow.commit()
    session = FlakySession()
    with pytest.raises(Notice, match="Этот товар больше недоступен") as error:
        await archive_video.send(uow, bot_with(session), USER, issue.id)
    assert url not in str(error.value)
    assert session.calls == []


@pytest.mark.parametrize("error_type", [TelegramBadRequest, TelegramNetworkError])
async def test_upstream_errors_are_sanitized_and_do_not_create_retries(uow, error_type):
    issue, _, _ = await _receipt(uow, sent=True)
    session = FlakySession(lambda method: error_type(method, f"private source: {POST}"))
    with pytest.raises(Notice, match="Не удалось отправить сообщение") as error:
        await archive_video.send(uow, bot_with(session), USER, issue.id)
    assert POST not in str(error.value)
    delivery = (await uow.session.scalars(select(VideoDelivery))).one()
    assert delivery.status == "sent" and delivery.attempts == 3


async def test_shared_rate_gate_limits_simultaneous_replays(filedb, monkeypatch):
    now = utc_now()
    monkeypatch.setattr(archive_video, "utc_now", lambda: now)
    async with filedb() as db:
        issue, _, _ = await _receipt(Uow(db), sent=True)
        issue_id = issue.id
    session = FlakySession()

    async def replay():
        async with filedb() as db:
            await archive_video.send(Uow(db), bot_with(session), USER, issue_id)

    outcomes = await asyncio.gather(replay(), replay(), return_exceptions=True)
    assert sum(result is None for result in outcomes) == 1
    assert sum(isinstance(result, Notice) for result in outcomes) == 1
    assert len(session.calls) == 1


@pytest.mark.parametrize("denial", ["foreign", "unknown", "unsupported"])
async def test_denial_releases_writer_before_the_caller_sends_telegram_hint(filedb, denial):
    async with filedb() as db:
        uow = Uow(db)
        issue, link, _ = await _receipt(uow)
        if denial == "unsupported":
            link.url, link.file_id = "https://t.me/+invite", None
            await uow.commit()
        user_id = OTHER if denial == "foreign" else USER
        issue_id = 99999 if denial == "unknown" else issue.id
        session = FlakySession()
        with pytest.raises(Notice, match="Этот товар больше недоступен"):
            await archive_video.send(uow, bot_with(session), user_id, issue_id)
        assert session.calls == []
        # The request's unit of work stays open while a Telegram error hint is sent.
        # A separate connection must be able to write immediately during that network wait.
        async with filedb() as writer:
            await writer.execute(text("PRAGMA busy_timeout=0"))
            await Uow(writer).users.touch(5001, None, "Concurrent buyer", None)
            await writer.commit()
