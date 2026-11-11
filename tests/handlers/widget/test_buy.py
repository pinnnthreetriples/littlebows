"""«Купить» on the card: the invoice is made only for the sum the buyer saw, once per nonce
(spec, tests 3, 4 and 6)."""

import asyncio
from datetime import timedelta

from aiogram import Bot
from sqlalchemy import delete, update
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.shop import PromoCode
from shop_bot.db.models.video_widget import VideoWidgetCard
from shop_bot.db.models.videos import VideoLink
from shop_bot.repos.uow import Uow
from shop_bot.services.lifetime import utc_now
from shop_bot.services.widgets import actions
from tests.handlers.harness import Chatter
from tests.handlers.widget.helpers import (
    ask,
    card,
    give_code,
    invoices,
    open_card,
    settings,
    settle_tasks,
)

TOTAL = 5 * 80


async def buy(dp, bot: Bot, opened: VideoWidgetCard, nonce: str = "nonce001", total: int = TOTAL):
    return await ask(
        dp, bot, f"v1:c:{opened.rev}:5:{total}:{nonce}", message_id=opened.message_id or 0
    )


async def refresh(dp, bot: Bot, opened: VideoWidgetCard) -> dict:
    return await ask(dp, bot, f"v1:g:{opened.rev}", message_id=opened.message_id or 0)


async def test_buying_makes_one_stars_invoice_for_the_shown_sum(
    client: Chatter, bot: Bot, dp, sessionmaker: async_sessionmaker
) -> None:
    opened = await open_card(client, sessionmaker)
    state = await buy(dp, bot, opened)
    await settle_tasks()
    if state["s"] == "prep":  # a slow Telegram: the card asks again
        state = await refresh(dp, bot, opened)
    assert (state["s"], state["n"], state["t"]) == ("inv", 5, TOTAL)
    assert state["u"].startswith("https://t.me/") and state["ex"] > 0
    (invoice,) = await invoices(sessionmaker)
    assert (invoice.method, invoice.stars, invoice.item, invoice.status) == (
        "stars",
        TOTAL,
        5,
        "pending",
    )
    assert (await card(sessionmaker)).invoice_id == invoice.id


async def test_a_changed_price_creates_no_invoice(
    client: Chatter, bot: Bot, dp, sessionmaker: async_sessionmaker
) -> None:
    opened = await open_card(client, sessionmaker)
    await settings(sessionmaker, video_price_stars="100")  # dearer, after the card was shown
    refused = await buy(dp, bot, opened)
    assert refused["code"] == "quote_changed" and refused["s"] == "chg" and refused["t"] == 500
    assert await invoices(sessionmaker) == []
    assert (await card(sessionmaker)).op_status is None  # nothing was accepted


async def test_an_expired_code_creates_no_invoice_at_the_old_discounted_sum(
    client: Chatter, bot: Bot, dp, sessionmaker: async_sessionmaker
) -> None:
    opened = await open_card(client, sessionmaker)
    await give_code(sessionmaker, 15)
    assert (await refresh(dp, bot, opened))["t"] == 340
    async with sessionmaker() as session:
        await session.execute(update(PromoCode).values(active=False))
        await session.commit()
    refused = await buy(dp, bot, opened, total=340)
    assert (refused["code"], refused["s"], refused["t"]) == ("quote_changed", "chg", 400)
    assert await invoices(sessionmaker) == []


async def test_stock_that_vanished_between_showing_and_buying_creates_no_invoice(
    client: Chatter, bot: Bot, dp, sessionmaker: async_sessionmaker
) -> None:
    opened = await open_card(client, sessionmaker)
    async with sessionmaker() as session:
        await session.execute(delete(VideoLink).where(VideoLink.id > 3))
        await session.commit()
    refused = await buy(dp, bot, opened)
    assert refused["code"] == "quote_changed" and refused["s"] == "lim" and refused["st"] == 3
    assert await invoices(sessionmaker) == []


async def test_a_wrong_sum_is_not_a_reason_to_open_a_dearer_invoice(
    client: Chatter, bot: Bot, dp, sessionmaker: async_sessionmaker
) -> None:
    opened = await open_card(client, sessionmaker)
    refused = await buy(dp, bot, opened, total=1)  # a widget that shows less than the bot computes
    assert refused["code"] == "quote_changed" and await invoices(sessionmaker) == []


async def test_the_same_nonce_again_returns_the_same_invoice(
    client: Chatter, bot: Bot, dp, sessionmaker: async_sessionmaker
) -> None:
    opened = await open_card(client, sessionmaker)
    await buy(dp, bot, opened)
    await settle_tasks()
    again = await buy(dp, bot, opened)  # the widget did not see the answer and asks again
    assert again["s"] == "inv" and again["t"] == TOTAL
    assert [i.id for i in await invoices(sessionmaker)] == [again["iid"]]


async def test_the_same_nonce_with_other_numbers_is_refused(
    client: Chatter, bot: Bot, dp, sessionmaker: async_sessionmaker
) -> None:
    opened = await open_card(client, sessionmaker)
    await buy(dp, bot, opened)
    await settle_tasks()
    other = await ask(
        dp, bot, f"v1:c:{opened.rev}:1:80:nonce001", message_id=opened.message_id or 0
    )
    assert other["code"] == "invalid"
    assert len(await invoices(sessionmaker)) == 1


async def test_two_taps_with_different_nonces_make_at_most_one_invoice(
    client: Chatter, bot: Bot, dp, sessionmaker: async_sessionmaker
) -> None:
    opened = await open_card(client, sessionmaker)
    first, second = await asyncio.gather(
        buy(dp, bot, opened, "nonce0a1"), buy(dp, bot, opened, "nonce0b2")
    )
    await settle_tasks()
    assert {first.get("code", "ok"), second.get("code", "ok")} <= {"ok", "busy", "stale"}
    assert len(await invoices(sessionmaker)) == 1


async def test_a_second_nonce_after_the_first_finished_finds_the_same_invoice(
    client: Chatter, bot: Bot, dp, sessionmaker: async_sessionmaker
) -> None:
    opened = await open_card(client, sessionmaker)
    await buy(dp, bot, opened)
    await settle_tasks()
    current = await card(sessionmaker)
    state = await ask(dp, bot, f"v1:s:{current.rev}:5", message_id=opened.message_id or 0)
    again = await ask(
        dp, bot, f"v1:c:{state['r']}:5:{TOTAL}:nonce002", message_id=opened.message_id or 0
    )
    await settle_tasks()
    assert len(await invoices(sessionmaker)) == 1 and again["s"] in ("inv", "prep")


async def test_a_restart_between_accepting_and_making_the_invoice_makes_exactly_one(
    client: Chatter, bot: Bot, dp, sessionmaker: async_sessionmaker
) -> None:
    opened = await open_card(client, sessionmaker)
    async with sessionmaker() as session:  # accepted a minute ago, and the process died
        uow = Uow(session)
        past = utc_now() - timedelta(minutes=1)
        assert await uow.widgets.accept(opened.id, "nonce001", "buy", 5, TOTAL, past)
        await uow.commit()
    assert actions._tasks == {}  # a new process knows of no running task
    waiting = await refresh(dp, bot, opened)
    assert waiting["s"] == "prep"
    again = await refresh(dp, bot, opened)  # the task is already running: no second one
    await settle_tasks()
    done = await refresh(dp, bot, opened)
    assert done["s"] == "inv" and again["s"] == "prep"
    retried = await buy(dp, bot, opened)  # the widget repeats its tap
    assert retried["s"] == "inv"
    assert len(await invoices(sessionmaker)) == 1


async def test_a_failed_operation_leaves_the_card_usable(
    client: Chatter, bot: Bot, dp, sessionmaker: async_sessionmaker, monkeypatch
) -> None:
    opened = await open_card(client, sessionmaker)

    async def broken(*_args: object, **_kw: object):
        raise RuntimeError("the provider is down")

    monkeypatch.setattr(actions, "open_invoice", broken)
    state = await buy(dp, bot, opened)
    await settle_tasks()
    state = await ask(dp, bot, f"v1:g:{state['r']}", message_id=opened.message_id or 0)
    assert state["s"] == "err" and state["m"]  # «Ничего не списано», with the reason in words
    assert await invoices(sessionmaker) == []
    later = await ask(dp, bot, f"v1:s:{state['r']}:5", message_id=opened.message_id or 0)
    assert later["s"] == "sel"  # «Обновить» brings the choice back
    assert (await card(sessionmaker)).op_status is None


async def test_the_buyer_can_change_the_count_while_an_invoice_is_open(
    client: Chatter, bot: Bot, dp, sessionmaker: async_sessionmaker
) -> None:
    opened = await open_card(client, sessionmaker)
    await buy(dp, bot, opened)
    await settle_tasks()
    state = await refresh(dp, bot, opened)
    assert state["s"] == "inv"
    changed = await ask(dp, bot, f"v1:s:{state['r']}:5", message_id=opened.message_id or 0)
    assert changed["s"] == "sel" and changed["n"] == 5
    assert len(await invoices(sessionmaker)) == 1  # the old invoice itself lives on
