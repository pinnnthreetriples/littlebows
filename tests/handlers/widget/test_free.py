"""«Получить бесплатно» on the card (a 100% promo code), and the races of two taps on a real
database (spec, tests 4 and 5)."""

import asyncio
from collections.abc import AsyncIterator

import pytest
from aiogram import Bot
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.shop import Order, PromoCode, User
from shop_bot.main import build_dispatcher
from shop_bot.repos.uow import Uow
from shop_bot.services.stars_bot import StarsBot
from tests.handlers.harness import USER_ID, Chatter
from tests.handlers.promo.helpers import archive
from tests.handlers.widget.helpers import (
    ask,
    card,
    give_code,
    invoices,
    open_card,
    settings,
    settle_tasks,
    switch_on,
)


async def orders(maker: async_sessionmaker) -> int:
    async with maker() as session:
        return int(await session.scalar(select(func.count()).select_from(Order)) or 0)


async def code_state(maker: async_sessionmaker) -> tuple[int, str | None]:
    async with maker() as session:
        promo = await session.scalar(select(PromoCode))
        user = await session.get(User, USER_ID)
        assert promo is not None and user is not None
        return promo.uses, user.promo_code


async def test_a_free_order_is_given_once_and_the_code_is_used_once(
    client: Chatter, bot: Bot, dp, sessionmaker: async_sessionmaker
) -> None:
    opened = await open_card(client, sessionmaker)
    await give_code(sessionmaker, 100)
    state = await ask(dp, bot, f"v1:g:{opened.rev}", message_id=opened.message_id or 0)
    assert state["fr"] == 1 and state["t"] == 0
    done = await ask(dp, bot, f"v1:f:{state['r']}:5:free0001", message_id=opened.message_id or 0)
    assert done["s"] == "sel" and "fr" not in done  # the code is used up: nothing is free now
    assert await orders(sessionmaker) == 1
    assert await code_state(sessionmaker) == (1, None)
    (invoice,) = await invoices(sessionmaker)
    assert (invoice.method, invoice.status, invoice.stars) == ("promo", "delivered", 0)
    assert (await card(sessionmaker)).op_status == "done"


async def test_the_same_nonce_after_the_commit_gives_nothing_twice(
    client: Chatter, bot: Bot, dp, sessionmaker: async_sessionmaker
) -> None:
    opened = await open_card(client, sessionmaker)
    await give_code(sessionmaker, 100)
    shown = await ask(dp, bot, f"v1:g:{opened.rev}", message_id=opened.message_id or 0)
    command = f"v1:f:{shown['r']}:5:free0001"
    await ask(dp, bot, command, message_id=opened.message_id or 0)
    again = await ask(dp, bot, command, message_id=opened.message_id or 0)
    assert again["s"] == "sel"
    assert await orders(sessionmaker) == 1 and (await code_state(sessionmaker))[0] == 1
    assert len(await invoices(sessionmaker)) == 1


async def test_a_new_nonce_after_the_order_finds_that_nothing_is_free_any_more(
    client: Chatter, bot: Bot, dp, sessionmaker: async_sessionmaker
) -> None:
    opened = await open_card(client, sessionmaker)
    await give_code(sessionmaker, 100)
    shown = await ask(dp, bot, f"v1:g:{opened.rev}", message_id=opened.message_id or 0)
    first = await ask(dp, bot, f"v1:f:{shown['r']}:5:free0001", message_id=opened.message_id or 0)
    second = await ask(dp, bot, f"v1:f:{first['r']}:5:free0002", message_id=opened.message_id or 0)
    assert (second["code"], second["s"], second["ot"]) == ("quote_changed", "chg", 0)
    assert await orders(sessionmaker) == 1


async def test_free_is_refused_when_the_order_is_not_free(
    client: Chatter, bot: Bot, dp, sessionmaker: async_sessionmaker
) -> None:
    opened = await open_card(client, sessionmaker)
    refused = await ask(dp, bot, f"v1:f:{opened.rev}:5:free0001", message_id=opened.message_id or 0)
    assert refused["code"] == "quote_changed" and refused["s"] == "chg"
    assert await orders(sessionmaker) == 0 and await invoices(sessionmaker) == []


async def test_buying_is_refused_when_the_order_became_free(
    client: Chatter, bot: Bot, dp, sessionmaker: async_sessionmaker
) -> None:
    opened = await open_card(client, sessionmaker)
    await give_code(sessionmaker, 100)
    refused = await ask(
        dp, bot, f"v1:c:{opened.rev}:5:400:nonce001", message_id=opened.message_id or 0
    )
    assert refused["code"] == "quote_changed" and refused["fr"] == 1
    assert await invoices(sessionmaker) == []


async def test_a_free_order_works_with_stars_switched_off(
    client: Chatter, bot: Bot, dp, sessionmaker: async_sessionmaker
) -> None:
    opened = await open_card(client, sessionmaker)
    await settings(sessionmaker, stars_enabled="0")
    await give_code(sessionmaker, 100)
    shown = await ask(dp, bot, f"v1:g:{opened.rev}", message_id=opened.message_id or 0)
    await ask(dp, bot, f"v1:f:{shown['r']}:5:free0001", message_id=opened.message_id or 0)
    assert await orders(sessionmaker) == 1


async def test_buying_with_stars_switched_off_says_so_and_creates_nothing(
    client: Chatter, bot: Bot, dp, sessionmaker: async_sessionmaker
) -> None:
    opened = await open_card(client, sessionmaker)
    await settings(sessionmaker, stars_enabled="0")
    refused = await ask(
        dp, bot, f"v1:c:{opened.rev}:5:400:nonce001", message_id=opened.message_id or 0
    )
    assert refused["code"] == "payment_unavailable" and refused["s"] == "nopay"
    assert await invoices(sessionmaker) == []


@pytest.fixture
async def real_dp(config: Settings, filedb: async_sessionmaker, stars_bot: Bot):
    """A dispatcher over the production engine (a file database), where sessions really race."""
    await archive(filedb, count=60)
    return build_dispatcher(config, filedb, StarsBot(bot=stars_bot))


async def a_card(maker: async_sessionmaker) -> int:
    async with maker() as session:
        uow = Uow(session)
        made = await uow.widgets.create(USER_ID, USER_ID, "ru", 1, 5)
        await uow.widgets.activate(made.id, 77)
        await uow.commit()
    await switch_on(maker)
    return 77


async def test_two_free_taps_at_once_give_one_order_and_use_the_code_once(
    bot: Bot, real_dp, filedb: async_sessionmaker
) -> None:
    message_id = await a_card(filedb)
    await give_code(filedb, 100)
    current = await card(filedb)
    results = await asyncio.gather(
        ask(real_dp, bot, f"v1:f:{current.rev}:5:free000a", message_id=message_id),
        ask(real_dp, bot, f"v1:f:{current.rev}:5:free000b", message_id=message_id),
    )
    assert len(results) == 2
    assert await orders(filedb) == 1
    assert (await code_state(filedb))[0] == 1
    assert len(await invoices(filedb)) == 1


async def test_two_buy_taps_at_once_on_a_real_database_make_one_invoice(
    bot: Bot, real_dp, filedb: async_sessionmaker
) -> None:
    message_id = await a_card(filedb)
    current = await card(filedb)
    await asyncio.gather(
        ask(real_dp, bot, f"v1:c:{current.rev}:5:400:nonce00a", message_id=message_id),
        ask(real_dp, bot, f"v1:c:{current.rev}:5:400:nonce00b", message_id=message_id),
    )
    await settle_tasks()
    assert len(await invoices(filedb)) == 1


@pytest.fixture(autouse=True)
async def _quiet() -> AsyncIterator[None]:
    yield
    await settle_tasks()
