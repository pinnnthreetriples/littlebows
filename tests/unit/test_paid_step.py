"""The moment an invoice becomes paid is the same whatever paid it: Stars, CryptoBot or a 100%
promo code. The beginner's set is fixed as the owner offers it then, the promo code is used once."""

import pytest
from aiogram.types import SuccessfulPayment
from sqlalchemy import func, select, update
from sqlalchemy.exc import OperationalError
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from shop_bot.db.models.admin_alerts import AdminAlert
from shop_bot.db.models.invoices import Invoice
from shop_bot.db.models.shop import PromoCode, PromoUse, User
from shop_bot.db.models.video_starter import VideoStarterItem, VideoStarterPlan
from shop_bot.repos.promos import PromoRepo
from shop_bot.repos.uow import Uow
from shop_bot.repos.video_starter import COUNT, VideoStarterRepo
from shop_bot.services import stars_paid
from shop_bot.services.checkout import open_free
from shop_bot.services.errors import Notice
from shop_bot.services.fulfil import check_crypto, deliver
from shop_bot.services.stars_settle import settle
from tests.analytics_capture import Recorder
from tests.unit.promo_fakes import add_user, make_code, paid_invoice
from tests.unit.stars_fakes import CONFIG, payment, recording_bot, row, saved
from tests.unit.starter_fakes import BUYER, STARTER, setup

pytestmark = pytest.mark.usefixtures("fixed_starter_draw")

WAYS = ["crypto", "stars", "free"]
CHARGE = "ch-1"


class Paid:
    async def get_status(self, _external_id: str) -> str:
        return "paid"


async def _open(maker: async_sessionmaker, way: str) -> None:
    """The beginners' offer is on; the buyer has the code applied and an unpaid invoice with it
    (a free purchase has no invoice before it is paid)."""
    await setup(maker)
    async with maker() as session:
        uow = Uow(session)
        uow.add(make_code(percent=100 if way == "free" else 25))
        await add_user(uow, BUYER)
        user = await uow.users.get(BUYER)
        assert user is not None
        user.promo_code = "SALE"
        if way != "free":
            invoice = await paid_invoice(uow, BUYER)
            invoice.method = "cryptobot" if way == "crypto" else "stars"
        await uow.commit()
        if way == "stars":
            await stars_paid.save(uow, stars_paid.Received.of(await _stars(session), BUYER))


async def _stars(session: AsyncSession) -> SuccessfulPayment:
    """What Telegram says about the Stars the buyer paid for the open invoice."""
    invoice = await session.scalar(select(Invoice))
    assert invoice is not None
    return payment(f"inv-{invoice.id}", CHARGE, invoice.stars)


async def _pay(maker: async_sessionmaker, way: str) -> bool:
    """Whether this call took the payment."""
    async with maker() as session:
        uow = Uow(session)
        if way == "free":
            try:
                return (await open_free(uow, BUYER, "video", 1)).status == "paid"
            except Notice:
                return False
        if way == "stars":
            record = await uow.stars_payments.by_charge(CHARGE)
            assert record is not None
            settled = await settle(uow, record.id)
            return settled is not None and settled.invoice is not None
        invoice = await session.scalar(select(Invoice))
        assert invoice is not None
        return await check_crypto(uow, Paid(), invoice) == "paid"


async def test_crypto_paid_after_a_ban_is_told_to_the_owner(
    sessionmaker: async_sessionmaker,
) -> None:
    """Stars are refused before they are taken; a crypto invoice made before the ban can still be paid."""
    await _open(sessionmaker, "crypto")
    async with sessionmaker() as session:
        await session.execute(update(User).where(User.id == BUYER).values(banned=True))
        await session.commit()
    assert await _pay(sessionmaker, "crypto")
    async with sessionmaker() as session:
        (alert,) = await session.scalars(select(AdminAlert.text))
    assert alert.startswith("⚠️ Забаненный покупатель") and "выставленный до бана" in alert


async def _change_offer(maker: async_sessionmaker) -> None:
    """The owner makes the beginners' set shorter and turns its order round."""
    async with maker() as session:
        uow = Uow(session)
        await uow.settings.set(COUNT, "2")
        await uow.video_starter.set_sequence(await uow.video_starter.resolve(STARTER[::-1]))
        await uow.commit()


async def _plan(session: AsyncSession) -> tuple[int, int, int] | None:
    """(videos promised, videos given, videos listed) of the buyer's own set."""
    plan = await session.get(VideoStarterPlan, BUYER)
    listed = await session.scalar(select(func.count()).select_from(VideoStarterItem))
    return None if plan is None else (plan.target_count, plan.next_position, int(listed or 0))


async def _uses(session: AsyncSession) -> tuple[int, int]:
    counted = await session.scalar(select(PromoCode.uses))
    return int(counted or 0), int(await session.scalar(select(func.count(PromoUse.id))) or 0)


@pytest.mark.parametrize("way", WAYS)
async def test_every_payment_fixes_the_set_and_uses_the_code_once(
    sessionmaker: async_sessionmaker, analytics_events: Recorder, way: str
) -> None:
    await _open(sessionmaker, way)
    assert await _pay(sessionmaker, way)
    await _change_offer(sessionmaker)
    assert not await _pay(sessionmaker, way)  # the second call finds nothing to take
    async with sessionmaker() as session:
        assert await _plan(session) == (5, 0, 5)
        assert await _uses(session) == (1, 1)
        assert list(await session.scalars(select(Invoice.status))) == ["paid"]
        user = await session.get(User, BUYER)
        assert user is not None and user.promo_code is None
    assert analytics_events.names() == ["invoice_paid"]


@pytest.mark.parametrize("way", WAYS)
async def test_a_changed_offer_does_not_change_what_was_paid_for(
    sessionmaker: async_sessionmaker, way: str
) -> None:
    await _open(sessionmaker, way)
    assert await _pay(sessionmaker, way)
    await _change_offer(sessionmaker)
    async with sessionmaker() as session:
        uow = Uow(session)
        invoice_id = await session.scalar(select(Invoice.id))
        assert invoice_id is not None
        given = await deliver(uow, invoice_id)
        assert given is not None and given.order_id is not None
        order = await uow.orders.get(given.order_id)
        assert order is not None and order.content == STARTER[0]
        assert await _plan(session) == (5, 1, 5)


@pytest.mark.parametrize("way", WAYS)
async def test_a_code_that_ran_out_refuses_only_the_free_purchase(
    sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch, way: str
) -> None:
    """Money that arrived is honoured; without money nothing at all is kept."""
    await _open(sessionmaker, way)

    async def ran_out(*_args: object) -> bool:
        return False

    monkeypatch.setattr(PromoRepo, "consume", ran_out)
    assert await _pay(sessionmaker, way) is (way != "free")
    async with sessionmaker() as session:
        assert await _uses(session) == (0, 0)
        assert await _plan(session) == (None if way == "free" else (5, 0, 5))
        statuses = list(await session.scalars(select(Invoice.status)))
        assert statuses == ([] if way == "free" else ["paid"])


@pytest.mark.parametrize(
    "error", [OperationalError("INSERT", {}, Exception("locked")), ValueError("a bug")]
)
async def test_a_set_that_cannot_be_fixed_keeps_the_stars_for_the_next_try(
    sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch, error: Exception
) -> None:
    await _open(sessionmaker, "stars")
    monkeypatch.setattr(stars_paid, "RETRY_DELAYS", (0.0, 0.0))
    async with sessionmaker() as session:
        paid = await _stars(session)
        invoice_id = await session.scalar(select(Invoice.id))
        assert invoice_id is not None
    real = VideoStarterRepo.freeze

    async def broken(self: VideoStarterRepo, user_id: int) -> None:
        await real(self, user_id)  # what it wrote goes away with the rest
        raise error

    with monkeypatch.context() as patch:
        patch.setattr(VideoStarterRepo, "freeze", broken)
        async with sessionmaker() as session:
            uow = Uow(session)
            reply = await stars_paid.stars_paid(uow, recording_bot(), CONFIG, paid, BUYER)
    assert reply == stars_paid.SOON_REPLY
    record = await saved(sessionmaker, CHARGE)
    assert record is not None and (record.status, record.invoice_id) == ("new", None)
    assert (await row(sessionmaker, invoice_id)).status == "pending"
    async with sessionmaker() as session:
        assert await _plan(session) is None and await _uses(session) == (0, 0)

    async with sessionmaker() as session:  # the background job, once the trouble is over
        bot = recording_bot()
        await stars_paid.settle_stars(Uow(session), bot, CONFIG)
        assert await _plan(session) == (5, 1, 5) and await _uses(session) == (1, 1)
    record = await saved(sessionmaker, CHARGE)
    assert record is not None and (record.status, record.invoice_id) == ("credited", invoice_id)
    assert (await row(sessionmaker, invoice_id)).stars_charge_id == CHARGE
