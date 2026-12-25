"""Money, promo codes, delivery and the beginners' videos: the paths that need a real unit of work
called in the test's own task."""

from datetime import timedelta

import pytest
from sqlalchemy.exc import IntegrityError, OperationalError
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.invoices import Invoice
from shop_bot.repos.span import ALL_TIME
from shop_bot.repos.stats import Money
from shop_bot.repos.uow import Uow
from shop_bot.services import fulfil, promo, stars_paid
from shop_bot.services.errors import Notice
from shop_bot.services.lifetime import utc_now
from shop_bot.services.video_counts import regular_parts
from shop_bot.services.video_starter import pick, pick_gifts
from tests.handlers.harness import ADMIN_ID
from tests.outbox import left
from tests.unit.promo_fakes import NOW, add_user, make_code
from tests.unit.stars_fakes import (
    CONFIG,
    OWNER,
    archive,
    invoice,
    orders,
    payment,
    recording_bot,
    row,
    saved,
    sent,
)
from tests.unit.starter_fakes import BUYER, setup


@pytest.fixture(autouse=True)
def forget(monkeypatch: pytest.MonkeyPatch) -> None:
    fulfil._told.clear()
    fulfil._alerted.clear()
    stars_paid._unsaved.clear()
    stars_paid._alerted.clear()
    monkeypatch.setattr(stars_paid, "RETRY_DELAYS", (0.0, 0.0))


async def test_a_refund_takes_back_what_the_player_has_and_names_the_shortfall(
    uow: Uow, monkeypatch: pytest.MonkeyPatch
) -> None:
    await add_user(uow, 7)
    assert await uow.wallet.clawback(999, 5, 1) == (0, 5)  # no such player
    assert await uow.wallet.clawback(7, 5, 1) == (0, 5)  # nothing on the account
    assert await uow.wallet.change(7, 8, "buy") is not None
    assert await uow.wallet.clawback(7, 10, 1) == (8, 2)
    assert await uow.wallet.change(7, 4, "buy") is not None

    async def spent_meanwhile(*_args: object, **_kwargs: object) -> None:
        return None

    monkeypatch.setattr(uow.wallet, "change", spent_meanwhile)
    assert await uow.wallet.clawback(7, 4, 2) == (0, 4)


async def test_a_payout_is_claimed_once(uow: Uow) -> None:
    await add_user(uow, 7)
    made = await uow.wallet.add_payout(7, 50, "request-1")
    assert await uow.wallet.claim_payout(made.id, utc_now()) is True
    assert await uow.wallet.claim_payout(made.id, utc_now()) is False


async def test_the_statistics_of_a_scenario_count_its_runs_and_what_the_offer_brought(
    uow: Uow,
) -> None:
    scenario = await uow.scenarios.add_scenario("Тест", ["wheel"], True)
    assert await uow.scenarios.offers(ALL_TIME) == []
    await add_user(uow, 7)
    now = utc_now()
    run = await uow.scenarios.start(7, scenario.id, now)
    run.offer_at = now
    uow.add(
        Invoice(
            user_id=7, kind="video", item=1, method="stars", status="paid", stars=80, cents=100,
            created_at=now, paid_at=now + timedelta(hours=1),
        )
    )  # fmt: skip
    await uow.commit()
    (one,) = await uow.scenarios.runs(ALL_TIME)
    assert (one.scenario_id, one.step, one.finished) == (scenario.id, 0, False)
    (offer,) = await uow.scenarios.offers(ALL_TIME)
    assert (offer.bought, offer.money, offer.used) == (True, Money(stars=80), False)


async def test_a_typed_promo_code_is_remembered_or_refused_with_the_reason(uow: Uow) -> None:
    uow.add(make_code())
    await add_user(uow, 7)
    await uow.commit()
    with pytest.raises(Notice) as refused:
        await promo.apply(uow, 7, "NOPE", "video", NOW)
    assert str(refused.value) == promo.NOT_FOUND
    with pytest.raises(Notice, match="start"):
        await promo.apply(uow, 8, "SALE", "video", NOW)
    given = await promo.apply(uow, 7, "SALE", "video", NOW)
    user = await uow.users.get(7)
    assert given.code == "SALE" and user is not None and user.promo_code == "SALE"


async def test_the_videos_text_has_the_owners_numbers_and_none_without_the_screen(
    uow: Uow,
) -> None:
    await uow.settings.set("video_bought_month", "1240")
    body = await regular_parts(uow)
    assert body is not None
    screen = await uow.screens.get("videos_regular")
    assert screen is not None
    await uow.session.delete(screen)
    await uow.commit()
    assert await regular_parts(uow) is None


async def test_a_pick_that_finds_fewer_videos_than_were_in_stock_says_so(
    sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    await setup(sessionmaker)
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.users.touch(BUYER, None, "Buyer", None)

        async def sold_out(*_args: object, **_kwargs: object) -> list:
            return []

        monkeypatch.setattr(uow.videos, "pick", sold_out)
        with pytest.raises(Notice, match="нет в наличии"):
            await pick(uow, BUYER, 7)


async def test_chests_need_enough_marked_videos_of_different_files(
    sessionmaker: async_sessionmaker,
) -> None:
    await setup(sessionmaker)
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.users.touch(BUYER, None, "Buyer", None)
        assert await pick_gifts(uow, BUYER, 1) == []  # nothing is marked 🎁
        first, second = (await uow.video_starter.gifts() or (await uow.video_starter.sequence()))[
            :2
        ]
        for link in (first, second):
            await uow.video_starter.toggle_gift(link.id)
        second.file_unique_id = first.file_unique_id  # two marks on one file
        await uow.flush()
        assert await pick_gifts(uow, BUYER, 2) == []


async def test_an_invoice_that_is_gone_is_neither_announced_nor_reported(
    sessionmaker: async_sessionmaker,
) -> None:
    bot = recording_bot()
    async with sessionmaker() as session:
        uow = Uow(session)
        await fulfil.announce(uow, bot, 9999)
        await fulfil._undeliverable(uow, bot, CONFIG, 9999, "причина")
    assert sent(bot, ADMIN_ID) == [] and sent(bot, OWNER) == []


async def test_an_invoice_claimed_but_not_found_stays_paid(
    sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    await archive(sessionmaker)
    invoice_id = await invoice(sessionmaker, status="paid")
    async with sessionmaker() as session:
        uow = Uow(session)

        async def nothing(*_args: object, **_kwargs: object) -> None:
            return None

        monkeypatch.setattr(uow.invoices, "get", nothing)
        assert await fulfil.deliver(uow, invoice_id) is None
    assert (await row(sessionmaker, invoice_id)).status == "paid"
    assert await orders(sessionmaker, OWNER) == []


async def test_the_same_payment_saved_twice_at_once_is_one_row(
    sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    received = stars_paid.Received("dup", None, "inv-1", "XTR", 160)  # told to the admins
    async with sessionmaker() as session:
        uow = Uow(session)
        first, alert = await stars_paid.save(uow, received)
        assert alert is not None
        real = uow.stars_payments.by_charge
        asked = 0

        async def late(charge: str):
            nonlocal asked
            asked += 1
            return None if asked == 1 else await real(charge)

        monkeypatch.setattr(uow.stars_payments, "by_charge", late)
        again, alert = await stars_paid.save(uow, received)
    assert (again.id, alert) == (first.id, None)
    assert len(await left(sessionmaker)) == 1  # one row, one message


async def test_a_payment_the_database_hid_and_cannot_find_raises(
    sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    received = stars_paid.Received("dup", OWNER, "inv-1", "XTR", 160)
    async with sessionmaker() as session:
        uow = Uow(session)
        await stars_paid.save(uow, received)

        async def never(_charge: str) -> None:
            return None

        monkeypatch.setattr(uow.stars_payments, "by_charge", never)
        with pytest.raises(IntegrityError):
            await stars_paid.save(uow, received)


async def test_a_paid_invoice_whose_delivery_hits_the_database_is_left_for_the_job(
    sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    await archive(sessionmaker)
    invoice_id = await invoice(sessionmaker)

    async def locked(*_args: object, **_kwargs: object) -> None:
        raise OperationalError("UPDATE", {}, Exception("database is locked"))

    monkeypatch.setattr(stars_paid, "complete", locked)
    async with sessionmaker() as session:
        reply = await stars_paid.stars_paid(
            Uow(session), recording_bot(), CONFIG, payment(f"inv-{invoice_id}", "ch-9"), OWNER
        )
    assert reply == stars_paid.PAID_REPLY
    assert (await row(sessionmaker, invoice_id)).status == "paid"
    assert await orders(sessionmaker, OWNER) == []
    saved_row = await saved(sessionmaker, "ch-9")
    assert saved_row is not None and saved_row.status == "credited"


async def test_the_job_tells_the_admins_of_a_payment_that_matches_nothing_once_it_is_saved(
    sessionmaker: async_sessionmaker,
) -> None:
    stars_paid._unsaved["lost"] = stars_paid.Received("lost", None, "junk", "XTR", 77)
    bot = recording_bot()
    async with sessionmaker() as session:
        await stars_paid.settle_stars(Uow(session), bot, CONFIG)
    assert not stars_paid._unsaved
    assert any("не сопоставлен" in text and "lost" in text for text in sent(bot, ADMIN_ID))
