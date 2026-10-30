"""The copier costs money: the confirmation shows the price, the start button debits it."""

from unittest.mock import AsyncMock

import pytest
from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.shop import BalanceOp, User
from shop_bot.keyboards.callbacks import SysCb
from shop_bot.repos.uow import Uow
from shop_bot.services.copier import CopierQueue
from tests.handlers import test_copier
from tests.handlers.harness import ADMIN_ID, USER_ID, Chatter

# Fixtures shared with the wizard tests.
config, queue, access = test_copier.config, test_copier.queue, test_copier.access
tasks, walk_to_confirmation = test_copier.tasks, test_copier.walk_to_confirmation


async def fund(sessionmaker: async_sessionmaker, cents: int, user_id: int = USER_ID) -> None:
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.users.add_balance(user_id, cents, kind="other", note="test")
        await uow.commit()


async def balance(sessionmaker: async_sessionmaker, user_id: int = USER_ID) -> int:
    async with sessionmaker() as session:
        user = await session.get(User, user_id)
        assert user is not None
        return user.balance_cents


async def ops(sessionmaker: async_sessionmaker, kind: str) -> list[BalanceOp]:
    async with sessionmaker() as session:
        stmt = select(BalanceOp).where(BalanceOp.kind == kind).order_by(BalanceOp.id)
        return list((await session.scalars(stmt)).all())


async def start(client: Chatter, sessionmaker: async_sessionmaker, cents: int) -> None:
    await client.say("/start")
    await fund(sessionmaker, cents, client.user_id)
    await client.press_data(SysCb(name="copier_new").pack())
    await client.say("@source_news")
    await client.say("@my_target_news")
    await client.press_data("copier_confirm_start")


async def test_confirmation_shows_price_and_balance(
    client: Chatter, sessionmaker: async_sessionmaker, queue: CopierQueue, access: AsyncMock
) -> None:
    await client.say("/start")
    await fund(sessionmaker, 1_050)
    await client.press_data(SysCb(name="copier_new").pack())
    await client.say("@source_news")
    await client.say("@my_target_news")
    assert "Стоимость: $4" in client.text()
    assert "Ваш баланс: $10.50" in client.text()
    assert "🚀 Запустить за $4" in client.buttons()


async def test_start_debits_the_price_with_the_task(
    client: Chatter, sessionmaker: async_sessionmaker, queue: CopierQueue, access: AsyncMock
) -> None:
    await start(client, sessionmaker, 1_000)
    (task,) = await tasks(sessionmaker)
    assert (task.status, task.charged_cents, task.refunded_cents) == ("pending", 400, 0)
    assert await balance(sessionmaker) == 600
    (charge,) = await ops(sessionmaker, "copier")
    assert (charge.delta_cents, charge.balance_after_cents) == (-400, 600)
    assert charge.note == f"задача №{task.id}"


async def test_not_enough_money_creates_nothing(
    client: Chatter, sessionmaker: async_sessionmaker, queue: CopierQueue, access: AsyncMock
) -> None:
    await start(client, sessionmaker, 100)
    assert await tasks(sessionmaker) == []
    assert await balance(sessionmaker) == 100
    assert await ops(sessionmaker, "copier") == []
    text = client.text()
    assert "Недостаточно средств" in text
    assert "Стоимость: $4" in text and "Ваш баланс: $1" in text and "Не хватает: $3" in text
    assert client.callback_for("💳 Пополнить баланс") == SysCb(name="topup").pack()


async def test_a_free_price_charges_nothing(
    client: Chatter, sessionmaker: async_sessionmaker, queue: CopierQueue, access: AsyncMock
) -> None:
    async with sessionmaker() as session:
        await Uow(session).settings.set("copier_price_cents", "0")
        await session.commit()
    await start(client, sessionmaker, 0)
    (task,) = await tasks(sessionmaker)
    assert task.charged_cents == 0
    assert await ops(sessionmaker, "copier") == []


async def test_admin_pays_like_everyone(
    admin: Chatter, sessionmaker: async_sessionmaker, queue: CopierQueue, access: AsyncMock
) -> None:
    await start(admin, sessionmaker, 1_000)
    (task,) = await tasks(sessionmaker)
    assert (task.user_id, task.charged_cents) == (ADMIN_ID, 400)
    assert await balance(sessionmaker, ADMIN_ID) == 600
    assert len(await ops(sessionmaker, "copier")) == 1


async def test_admin_without_money_is_asked_to_top_up(
    admin: Chatter, sessionmaker: async_sessionmaker, queue: CopierQueue, access: AsyncMock
) -> None:
    await start(admin, sessionmaker, 0)
    assert "Недостаточно средств" in admin.text()
    assert await tasks(sessionmaker) == []


async def test_stopping_a_waiting_task_returns_the_price_once(
    client: Chatter, sessionmaker: async_sessionmaker, queue: CopierQueue, access: AsyncMock
) -> None:
    await start(client, sessionmaker, 1_000)
    (task,) = await tasks(sessionmaker)
    await client.press_data(SysCb(name="channel_copier").pack())
    stop = client.callback_for("⏹ Остановить")
    await client.press_data(stop)
    assert any("$4 возвращены на баланс" in alert for alert in client.alerts())
    assert await balance(sessionmaker) == 1_000
    (back,) = await ops(sessionmaker, "copier_refund")
    assert back.delta_cents == 400

    await client.press_data(stop)  # a second tap on an old button
    assert await balance(sessionmaker) == 1_000
    assert len(await ops(sessionmaker, "copier_refund")) == 1
    assert (await tasks(sessionmaker))[0].refunded_cents == task.charged_cents


async def test_stopping_a_running_task_keeps_the_money(
    client: Chatter, sessionmaker: async_sessionmaker, queue: CopierQueue, access: AsyncMock
) -> None:
    await start(client, sessionmaker, 1_000)
    (task,) = await tasks(sessionmaker)
    async with sessionmaker() as session:
        await Uow(session).copier.mark_started(task.id)
        await session.commit()
    await client.press_data(SysCb(name="copier_stop", arg=task.id).pack())
    assert await balance(sessionmaker) == 600
    assert await ops(sessionmaker, "copier_refund") == []


@pytest.fixture
async def settings_screen(admin: Chatter) -> Chatter:
    await admin.say("/admin")
    await admin.press("⚙️ Настройки")
    await admin.press("📥 Копирование каналов")
    return admin


async def saved(sessionmaker: async_sessionmaker) -> str:
    async with sessionmaker() as session:
        return await Uow(session).settings.get("copier_price_cents")


async def test_admin_sets_the_price_in_dollars(
    settings_screen: Chatter, sessionmaker: async_sessionmaker
) -> None:
    admin = settings_screen
    assert "Цена запуска копирования канала, $: $4" in admin.buttons()
    await admin.press("Цена запуска")
    await admin.say("4,5")
    assert await saved(sessionmaker) == "450"
    assert "Цена запуска копирования канала, $: $4.50" in admin.buttons()
    await admin.press("Цена запуска")
    await admin.say("0")
    assert await saved(sessionmaker) == "0"
    assert "Цена запуска копирования канала, $: $0" in admin.buttons()


@pytest.mark.parametrize("bad", ["abc", "-1", "101", "4.555", "400000", "1e2", ""])
async def test_admin_price_is_validated(
    settings_screen: Chatter, sessionmaker: async_sessionmaker, bad: str
) -> None:
    await settings_screen.press("Цена запуска")
    await settings_screen.say(bad or " ")
    assert await saved(sessionmaker) == "400"
