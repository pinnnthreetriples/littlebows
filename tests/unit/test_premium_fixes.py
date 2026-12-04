"""Hold abuse, an undeliverable copy, the refund of an owed copy, the one-time channel warning, the
drafts made for premium videos that have none."""

from aiogram import Bot
from aiogram.types import RefundedPayment
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.premium import PremiumOffer
from shop_bot.db.models.shop import Order, StarsPayment
from shop_bot.db.models.videos import VideoIssue, VideoLink
from shop_bot.repos.uow import Uow
from shop_bot.services.premium_alerts import announce
from shop_bot.services.premium_draft import backfill
from shop_bot.services.premium_hold import HELD_BY_YOU
from shop_bot.services.stars_refund import stars_refunded
from tests.handlers.harness import ADMIN_ID
from tests.unit.premium_fakes import PREMIUM
from tests.unit.premium_shop import expire_holds, hold, invoice, offer, pay, purchases
from tests.unit.stars_fakes import CONFIG, recording_bot, row, sent
from tests.unit.test_premium_capture import connect, deliver, message

A, B = 971, 972


async def _expiry(maker: async_sessionmaker, offer_id: int, user_id: int):
    async with maker() as session:
        copy = await Uow(session).premium.copy_of(offer_id, user_id)
        assert copy is not None
        return copy.invoice_id, copy.expires_at


async def test_repeated_pre_checkouts_never_move_a_live_hold(
    sessionmaker: async_sessionmaker,
) -> None:
    offer_id = await offer(sessionmaker, stock=3)
    first, second = (
        await invoice(sessionmaker, A, offer_id),
        await invoice(sessionmaker, A, offer_id),
    )
    assert await hold(sessionmaker, first) is None
    held = await _expiry(sessionmaker, offer_id, A)
    assert await hold(sessionmaker, first) is None  # the same invoice again: it stands as it is
    assert await hold(sessionmaker, second) == HELD_BY_YOU  # another invoice cannot take it over
    assert await _expiry(sessionmaker, offer_id, A) == held
    assert await purchases(sessionmaker, offer_id) == [(A, "held")]


async def test_a_copy_that_cannot_be_queued_is_owed_back_and_told_to_the_admins(
    sessionmaker: async_sessionmaker,
) -> None:
    offer_id = await offer(sessionmaker, stock=2)
    async with sessionmaker() as session:
        link = await session.scalar(select(VideoLink))
        assert link is not None
        link.url, link.file_id = "https://example.com/not-a-post", None
        await session.commit()
    number = await invoice(sessionmaker, A, offer_id)
    assert await hold(sessionmaker, number) is None
    given = await pay(sessionmaker, number)
    assert given is not None and given.order_id is None
    assert await purchases(sessionmaker, offer_id) == [(A, "refund_due")]
    async with sessionmaker() as session:
        (order,) = (await session.scalars(select(Order))).all()
        assert order.status == "cancelled"
        assert await session.scalar(select(func.count()).select_from(VideoIssue)) == 0
    bot = recording_bot()
    async with sessionmaker() as session:
        await announce(Uow(session), bot, CONFIG)
    (text,) = sent(bot, ADMIN_ID)
    assert "Нужен возврат" in text and "не удалось поставить в выдачу" in text


async def test_the_sold_out_notice_waits_for_the_last_paid_copy_and_comes_once(
    sessionmaker: async_sessionmaker,
) -> None:
    offer_id = await offer(sessionmaker, stock=2)
    first, second = (
        await invoice(sessionmaker, A, offer_id),
        await invoice(sessionmaker, B, offer_id),
    )
    bot = recording_bot()
    assert await hold(sessionmaker, first) is None
    assert await hold(sessionmaker, second) is None  # both copies are held, none sold yet
    await pay(sessionmaker, first)
    for _ in range(2):
        async with sessionmaker() as session:
            await announce(Uow(session), bot, CONFIG)
    assert not any("распродан" in text for text in sent(bot, ADMIN_ID))
    await pay(sessionmaker, second)
    for _ in range(3):
        async with sessionmaker() as session:
            await announce(Uow(session), bot, CONFIG)
    assert len([text for text in sent(bot, ADMIN_ID) if "распродан" in text]) == 1


async def _stars_refund(maker: async_sessionmaker, number: int, bot: Bot) -> None:
    async with maker() as session:
        session.add(
            StarsPayment(
                charge_id="ch-owed",
                payer_id=B,
                payload=f"inv-{number}",
                currency="XTR",
                total_amount=160,
                status="credited",
                invoice_id=number,
            )
        )
        await session.commit()
    refund = RefundedPayment(
        currency="XTR",
        total_amount=160,
        invoice_payload=f"inv-{number}",
        telegram_payment_charge_id="ch-owed",
    )
    async with maker() as session:
        await stars_refunded(Uow(session), bot, CONFIG, refund)


async def test_stars_taken_back_for_an_owed_copy_settle_it_and_say_nothing_was_given(
    sessionmaker: async_sessionmaker,
) -> None:
    offer_id = await offer(sessionmaker, stock=1)
    late, other = await invoice(sessionmaker, B, offer_id), await invoice(sessionmaker, A, offer_id)
    assert await hold(sessionmaker, late) is None
    await expire_holds(sessionmaker)
    assert await hold(sessionmaker, other) is None
    await pay(sessionmaker, other)
    await pay(sessionmaker, late)
    assert (B, "refund_due") in await purchases(sessionmaker, offer_id)
    bot = recording_bot()
    await _stars_refund(sessionmaker, late, bot)
    assert (B, "refunded") in await purchases(sessionmaker, offer_id)
    (report,) = sent(bot, ADMIN_ID)
    assert "копия не выдавалась" in report and "забрать нельзя" not in report
    assert (await row(sessionmaker, late)).status == "delivered"


async def test_a_conflict_of_two_copies_is_told_once_not_on_every_edit(
    sessionmaker: async_sessionmaker,
) -> None:
    await connect(sessionmaker)
    await offer(sessionmaker, number=7)
    await offer(sessionmaker, number=8)
    async with sessionmaker() as session:
        link = await session.scalar(select(VideoLink).where(VideoLink.url.like("%/8")))
        assert link is not None
        link.file_unique_id = "unique-7"
        other = await session.scalar(select(VideoLink).where(VideoLink.url.like("%/7")))
        assert other is not None
        other.file_unique_id = "unique-7"
        await session.commit()
    first = await deliver(sessionmaker, message(PREMIUM, 7, "unique-7"))
    assert first and all(
        "копии не слиты" in text and "Новое премиум-видео" not in text for text in first
    )
    assert await deliver(sessionmaker, message(PREMIUM, 7, "unique-7")) == []


async def test_a_premium_video_without_an_offer_gets_its_draft_in_the_background(
    sessionmaker: async_sessionmaker,
) -> None:
    async with sessionmaker() as session:
        session.add(
            VideoLink(
                url="https://t.me/c/3333333333/21",
                channel_role="premium",
                file_id="f",
                file_unique_id="u",
                media_kind="video",
            )
        )
        await session.commit()
    bot = recording_bot()
    async with sessionmaker() as session:
        assert await backfill(Uow(session), bot, CONFIG) == 1
    async with sessionmaker() as session:
        (draft,) = (await session.scalars(select(PremiumOffer))).all()
        assert (draft.status, draft.name) == ("draft", "Премиум-видео №21")
        assert await backfill(Uow(session), bot, CONFIG) == 0
    assert len(sent(bot, ADMIN_ID)) == 1
