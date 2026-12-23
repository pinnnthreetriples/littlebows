"""The admins' journal, the actions that need more made for them: the pool of Stars bots, the copy of
the base, admins, broadcasts, deliveries, premium videos, channels and the beginners' videos."""

from collections.abc import AsyncIterator
from datetime import timedelta
from typing import Any

import pytest
from aiogram import Bot
from aiogram.types import Chat
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.shop import User
from shop_bot.handlers.admin import backup, broadcast
from shop_bot.handlers.admin.broadcast import broadcast_section, on_message
from shop_bot.handlers.admin.common import adm
from shop_bot.handlers.admin.repeat import repeat_section
from shop_bot.main import build_dispatcher
from shop_bot.repos.uow import Uow
from shop_bot.services.lifetime import utc_now
from shop_bot.services.repeat import runner
from shop_bot.services.stars_bot import POOL, StarsBot
from shop_bot.services.stars_pool import Spare, dump
from tests.handlers.direct_messaging import Panel, packed, repeat_made
from tests.handlers.harness import ADMIN_ID, TEST_TOKEN, USER_ID, Chatter, RecordingSession
from tests.handlers.premium.helpers import owed_copy
from tests.handlers.test_order_delivery_actions import stuck
from tests.handlers.test_video_delivery_admin import uncertain
from tests.handlers.test_video_sources import change_channel, open_sources
from tests.journal_rows import journal
from tests.unit.premium_shop import offer
from tests.unit.starter_fakes import setup
from tests.unit.video_delivery_fakes import deliveries

SPARE, CURRENT = "3:spare", "2:stars"


@pytest.fixture
def config() -> Settings:
    return Settings(bot_token=TEST_TOKEN, admin_ids=(ADMIN_ID, 77), auto_translate=False)


@pytest.fixture
async def dp(config: Settings, sessionmaker: async_sessionmaker) -> AsyncIterator[Any]:
    made: list[Bot] = []

    def make(token: str) -> Bot:
        made.append(Bot(token, session=RecordingSession()))
        return made[-1]

    yield build_dispatcher(config, sessionmaker, StarsBot(make=make, bot=make(CURRENT)))
    for bot in made:
        await bot.session.close()


@pytest.fixture
async def panel(uow: Uow, sessionmaker: async_sessionmaker) -> AsyncIterator[Panel]:
    panel = Panel(uow, sessionmaker)
    yield panel
    await panel.close()


async def _rows(maker: async_sessionmaker) -> list[tuple[str, ...]]:
    rows = await journal(maker)
    assert {row[0] for row in rows} <= {ADMIN_ID}
    return [row[1:] for row in rows]


async def test_the_pool_of_stars_bots_never_shows_a_token(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await admin.say("/admin")
    await admin.press_data(adm("starspool"))
    await admin.press("➕ Добавить бота")
    await admin.say(CURRENT)  # takes the payments now: refused
    assert await _rows(sessionmaker) == []
    await admin.say(SPARE)
    assert await _rows(sessionmaker) == [("pool_add", "@shop_test_bot", "", "")]
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.settings.set(POOL, dump([Spare(SPARE, "full_bot", utc_now(), 1)]))
        await uow.commit()
    await admin.press_data(adm("starspool"))
    await admin.press("🗑 Убрать 1. @full_bot")
    await admin.press("🗑 Да, убрать")
    rows = await _rows(sessionmaker)
    assert rows[1:] == [("pool_remove", "@full_bot", "", "")]
    assert "spare" not in str(rows)


async def test_a_copy_of_the_base_is_told_only_when_it_was_sent(
    admin: Chatter, sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    fails = True

    async def send(*_: object) -> int:
        if fails:
            raise OSError("no room")
        return 1

    monkeypatch.setattr(backup, "send_backup", send)
    await admin.say("/admin")
    with pytest.raises(OSError, match="no room"):
        await admin.press_data(adm("backup", "make"))
    assert await _rows(sessionmaker) == []
    fails = False
    await admin.press_data(adm("backup", "make"))
    assert await _rows(sessionmaker) == [("backup", "", "", "")]


async def test_an_admin_taken_away_once(admin: Chatter, sessionmaker: async_sessionmaker) -> None:
    async with sessionmaker() as session:
        uow = Uow(session)
        uow.add(User(id=USER_ID, first_name="Анна"))
        await uow.flush()
        await uow.admins.add(USER_ID, ADMIN_ID)
        await uow.commit()
    await admin.say("/admin")
    for _ in range(2):  # the second press finds nobody
        await admin.press_data(adm("admins", "delok", USER_ID))
    assert await _rows(sessionmaker) == [("admin_remove", f"Анна (id {USER_ID})", "", "")]


async def test_a_broadcast_is_told_once_without_its_link(
    panel: Panel, sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(broadcast, "spawn", lambda coro, *_: coro.close())
    await broadcast_section(panel.ctx, packed("broadcast", "new"))
    text = "Скидка https://x.test/secret до воскресенья " + "и" * 80
    await on_message(panel.message(text), panel.ctx, await panel.input_payload())
    await broadcast_section(panel.ctx, packed("broadcast", "confirm"))
    assert await _rows(sessionmaker) == []
    await broadcast_section(panel.ctx, packed("broadcast", "send"))
    [(action, target, _, _)] = await _rows(sessionmaker)
    assert action == "broadcast" and target.startswith("№1, «Скидка (ссылка) до воскресенья и")
    assert target.endswith("и…»")


async def test_a_repeating_one_sent_now(
    panel: Panel, sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    async def send_now(*_: object) -> None: ...

    monkeypatch.setattr(runner, "send_now", send_now)
    made = await repeat_made(panel, "Акция")
    await repeat_section(panel.ctx, packed("repeat", "nowok", made.id))
    await panel.ctx.uow.commit()
    assert await _rows(sessionmaker) == [("broadcast", "«Акция», вне расписания", "", "")]


async def test_deliveries_settled_by_hand(admin: Chatter, sessionmaker: async_sessionmaker) -> None:
    item_id = await uncertain(sessionmaker)
    order_id = (await deliveries(sessionmaker))[0].order_id
    await admin.say("/admin")
    for _ in range(2):  # the second press finds it settled
        await admin.press_data(adm("video_delivery", "sent", item_id, value="confirm"))
    assert await _rows(sessionmaker) == [("delivery_sent", f"заказ №{order_id}, 1 видео", "", "")]


async def test_the_videos_of_an_order_leave_one_row_together(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    order_id = await stuck(sessionmaker, status="uncertain")
    await admin.say("/admin")
    await admin.press_data(adm("order", "card", order_id, 1, "delivery_list|uncertain"))
    await admin.press("🔁 Повторить · 2")
    assert await _rows(sessionmaker) == []
    await admin.press("Подтвердить")
    assert await _rows(sessionmaker) == [("delivery_retry", f"заказ №{order_id}, 2 видео", "", "")]


PREMIUM = {
    "hide": ([":hide"], ("«Выпуск»", "в продаже", "скрыт")),
    "name": ([":name", "Клад"], ("«Клад»: название", "Выпуск", "Клад")),
    "stars": ([":stars", "200"], ("«Выпуск»: цена", "160 ⭐", "200 ⭐")),
    "cents": ([":cents", "3"], ("«Выпуск»: цена", "$2", "$3")),
    "stock": ([":stock", "5"], ("«Выпуск»: тираж", "1", "5")),
    "more": ([":more", "2"], ("«Выпуск»: добавлено копий", "", "2")),
}


@pytest.mark.parametrize("name", PREMIUM)
async def test_premium_offers(admin: Chatter, sessionmaker: async_sessionmaker, name: str) -> None:
    offer_id = await offer(sessionmaker)
    async with sessionmaker() as session:
        found = await Uow(session).premium.get(offer_id)
        assert found is not None
        found.name = "Выпуск"
        await session.commit()
    steps, row = PREMIUM[name]
    await admin.say("/admin")
    for step in steps:
        if step.startswith(":"):
            await admin.press_data(adm("premium", step[1:], offer_id))
        else:
            await admin.say(step)
    assert await _rows(sessionmaker) == [("premium_edit", *row)]


async def test_an_owed_refund_is_told_once(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    offer_id = await offer(sessionmaker)
    owed = await owed_copy(sessionmaker, offer_id, 811, 812)
    await admin.say("/admin")
    for _ in range(2):
        await admin.press_data(adm("premium", "handled", owed))
    assert await _rows(sessionmaker) == [("premium_refund", f"покупка №{owed}", "", "")]


async def test_a_channel_is_told_by_its_role_and_not_by_its_address(
    admin: Chatter, bot: Bot, sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    async def get_chat(reference: Any) -> Chat:
        return Chat(id=int(reference), type="channel", title="Archive")

    monkeypatch.setattr(bot, "get_chat", get_chat)
    await open_sources(admin)
    await change_channel(admin, "starter")
    await admin.say("-1005555555555")
    assert await _rows(sessionmaker) == [("channel", "для новичков", "", "изменено")]


async def test_the_beginners_videos(admin: Chatter, sessionmaker: async_sessionmaker) -> None:
    await setup(sessionmaker)
    await admin.say("/admin")
    await admin.press_data(adm("video_starter", "preset", 3))
    await admin.press_data(adm("video_starter", "toggle"))
    await admin.press_data(adm("video_starter", "clear"))
    rows = await _rows(sessionmaker)
    assert [row[0] for row in rows] == ["setting", "setting", "starter"]
    assert rows[0][2:] == ("5", "3") and rows[1][2:] == ("включено", "выключено")


async def test_a_waiting_video_hurried_up(admin: Chatter, sessionmaker: async_sessionmaker) -> None:
    later = utc_now() + timedelta(hours=5)
    order_id = await stuck(sessionmaker, status="pending", next_attempt_at=later, attempts=2)
    await admin.say("/admin")
    await admin.press_data(adm("order", "card", order_id, 1, "delivery_list|failed"))
    await admin.press_data(adm("order", "now", order_id, 1, "delivery_list|failed"))
    assert await _rows(sessionmaker) == [("delivery_retry", f"заказ №{order_id}, 2 видео", "", "")]
