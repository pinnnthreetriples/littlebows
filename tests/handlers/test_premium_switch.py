"""«🎬 Видео»: the emergency switch of premium sales and the premium line of the card."""

from datetime import datetime
from types import SimpleNamespace
from zoneinfo import ZoneInfo

import pytest
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.handlers.admin.stats_money import SIGNS, pay_line
from shop_bot.handlers.admin.videos import switch_premium_sales
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.repos.list_rows import PayInfo, PayRow, Who
from shop_bot.repos.uow import Uow
from shop_bot.services import main_only
from shop_bot.services.errors import Notice
from tests.handlers.harness import ADMIN_ID
from tests.unit.premium_shop import hold, invoice, offer, pay
from tests.unit.stars_fakes import CONFIG

OFF = "💎 Продажи премиума: выключены"


async def _on(maker: async_sessionmaker) -> bool:
    async with maker() as session:
        return await Uow(session).settings.get_bool("premium_sales", fresh=True)


async def test_the_main_admin_switches_premium_sales_off_and_on_from_the_card(
    admin, sessionmaker: async_sessionmaker
) -> None:
    await admin.say("/admin")
    await admin.press("🎬 Видео")
    assert "💎 Продажи премиума: включены" in admin.text()
    await admin.press("⏸ Выключить продажи премиума")
    assert OFF in admin.text() and not await _on(sessionmaker)
    await admin.press("▶️ Включить продажи премиума")
    assert "включены" in admin.text() and await _on(sessionmaker)


async def test_the_card_counts_the_copies_sold_and_their_revenue(
    admin, sessionmaker: async_sessionmaker
) -> None:
    offer_id = await offer(sessionmaker, stock=2)
    number = await invoice(sessionmaker, 951, offer_id)
    assert await hold(sessionmaker, number) is None
    assert await pay(sessionmaker, number) is not None
    await admin.say("/admin")
    await admin.press("🎬 Видео")
    assert "продано 1 на $2" in admin.text()


def test_only_the_main_admin_may_switch() -> None:
    """The dispatcher asks this before the handler (test_main_only.py presses the button)."""
    refusal = main_only.of_press(AdmCb(section="videos", action="premium_off"))
    main_only.require(CONFIG, ADMIN_ID, refusal)
    with pytest.raises(Notice, match="только главный админ"):
        main_only.require(CONFIG, ADMIN_ID + 1, refusal)


def test_a_premium_payment_is_listed_without_a_count() -> None:
    who = Who(7, "name", "First")
    info = PayInfo("premium", 7, "stars", 160, 200, None, False)
    line = pay_line(PayRow(who, datetime(2026, 1, 1), info), ZoneInfo("UTC"))
    assert SIGNS["premium"] in line and "×" not in line


async def test_a_double_tap_cannot_turn_sales_back_on(sessionmaker: async_sessionmaker) -> None:
    async with sessionmaker() as session:
        ctx = SimpleNamespace(config=CONFIG, user_id=ADMIN_ID, uow=Uow(session))
        await switch_premium_sales(ctx, False)
        await switch_premium_sales(ctx, False)
    assert not await _on(sessionmaker)
    async with sessionmaker() as session:
        ctx = SimpleNamespace(config=CONFIG, user_id=ADMIN_ID, uow=Uow(session))
        await switch_premium_sales(ctx, True)
    assert await _on(sessionmaker)
