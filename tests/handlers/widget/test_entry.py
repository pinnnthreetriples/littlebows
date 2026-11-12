"""Who is offered the card, and the ways back to the ordinary screens (spec, test 15)."""

import json

import pytest
from aiogram import Bot
from aiogram.exceptions import TelegramBadRequest, TelegramNetworkError
from aiogram.methods import DeleteMessage, TelegramMethod
from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.shop import User
from shop_bot.db.models.video_widget import VideoWidgetCard
from shop_bot.db.models.videos import VideoLink
from shop_bot.services.widgets.api import SendWidget
from shop_bot.services.widgets.entry import in_rollout, pilot_ids
from tests.handlers.harness import ADMIN_ID, USER_ID, Chatter, RecordingSession
from tests.handlers.widget.helpers import ask, card, open_card, settings, switch_on

BUY = "🎬 Купить видео"
ORDINARY = "5 видео"  # a button of the ordinary screen


def widgets(bot: Bot) -> list[SendWidget]:
    assert isinstance(bot.session, RecordingSession)
    return [c for c in bot.session.calls if isinstance(c, SendWidget)]


async def count_cards(maker: async_sessionmaker, *statuses: str) -> int:
    async with maker() as session:
        stmt = select(func.count()).select_from(VideoWidgetCard)
        if statuses:
            stmt = stmt.where(VideoWidgetCard.status.in_(statuses))
        return int(await session.scalar(stmt) or 0)


async def tap(client: Chatter) -> None:
    await client.say("/start")
    await client.tap(BUY)


async def test_with_the_cards_switched_off_everyone_sees_the_ordinary_screen(
    client: Chatter, bot: Bot, sessionmaker: async_sessionmaker
) -> None:
    await settings(sessionmaker, video_widgets_pilot_ids=str(USER_ID))  # a pilot, but switched off
    await tap(client)
    assert ORDINARY in client.buttons() and widgets(bot) == []


async def test_a_pilot_gets_the_card_with_the_buttons_of_the_owners_screen(
    client: Chatter, bot: Bot, sessionmaker: async_sessionmaker
) -> None:
    await open_card(client, sessionmaker)
    (sent,) = widgets(bot)
    assert sent.allow_queries is True and sent.chat_id == USER_ID
    assert sent.caption is None  # the owner chose an empty caption
    assert "TelegramWidget" in sent.html and 'dir="ltr"' in sent.html
    state = json.loads(sent.chat_data or "")
    assert (state["v"], state["s"], state["n"]) == (1, "sel", 5)
    assert client.buttons() == ["Обычный экран", "В меню"]


async def test_somebody_who_is_not_in_the_pilot_keeps_the_ordinary_screen(
    client: Chatter, bot: Bot, sessionmaker: async_sessionmaker
) -> None:
    await switch_on(sessionmaker, pilot=(ADMIN_ID,))
    await tap(client)
    assert ORDINARY in client.buttons() and widgets(bot) == []


async def test_the_share_of_users_is_fixed_by_the_id_not_by_luck(
    client: Chatter, bot: Bot, sessionmaker: async_sessionmaker
) -> None:
    assert not any(in_rollout(n, 0) for n in range(500))
    assert all(in_rollout(n, 100) for n in range(500))
    chosen = {n for n in range(2000) if in_rollout(n, 30)}
    assert chosen == {n for n in range(2000) if in_rollout(n, 30)}  # the same ones every time
    assert 500 < len(chosen) < 700  # about a third
    assert chosen <= {n for n in range(2000) if in_rollout(n, 40)}  # a bigger share keeps them
    await settings(sessionmaker, video_widgets_enabled="1", video_widgets_rollout_percent="100")
    await tap(client)
    assert len(widgets(bot)) == 1


def test_the_pilot_list_ignores_what_is_not_an_id() -> None:
    assert pilot_ids(" 12, x,34 ,,5.5, -7") == {12, 34, -7}
    assert pilot_ids("") == set()


async def test_a_buyer_who_chose_the_ordinary_screen_is_not_offered_the_card_again(
    client: Chatter, bot: Bot, sessionmaker: async_sessionmaker
) -> None:
    await open_card(client, sessionmaker)
    await client.press("Обычный экран")
    assert ORDINARY in client.buttons()
    async with sessionmaker() as session:
        user = await session.get(User, USER_ID)
        assert user is not None and user.video_ui == "classic"
    assert await count_cards(sessionmaker, "active", "sending") == 0
    await client.tap(BUY)
    assert ORDINARY in client.buttons() and len(widgets(bot)) == 1


async def test_menu_under_the_card_closes_it_and_shows_the_main_screen(
    client: Chatter, bot: Bot, sessionmaker: async_sessionmaker
) -> None:
    opened = await open_card(client, sessionmaker)
    await client.press("В меню")
    assert "Добро пожаловать" in client.text()
    assert (await card(sessionmaker, USER_ID, "closed")).id == opened.id
    answer = await ask(dp=client.dp, bot=bot, data="v1:g:1", message_id=opened.message_id or 0)
    assert answer["s"] == "old"


async def test_a_new_card_replaces_the_old_one(
    client: Chatter, bot: Bot, sessionmaker: async_sessionmaker
) -> None:
    first = await open_card(client, sessionmaker)
    await client.tap(BUY)
    assert await count_cards(sessionmaker, "active") == 1
    assert (await card(sessionmaker)).id != first.id
    assert (await card(sessionmaker, USER_ID, "closed")).id == first.id
    assert isinstance(bot.session, RecordingSession)
    gone = [c for c in bot.session.calls if isinstance(c, DeleteMessage)]
    assert first.message_id in [c.message_id for c in gone]  # the old card is removed


async def test_another_screen_takes_the_chat_over_without_editing_the_card(
    client: Chatter, bot: Bot, sessionmaker: async_sessionmaker
) -> None:
    opened = await open_card(client, sessionmaker)
    await client.tap("💎 Полный доступ")
    assert isinstance(bot.session, RecordingSession)
    edits = [c for c in bot.session.calls if type(c).__name__.startswith("EditMessage")]
    assert edits == []  # a widget cannot be edited into a text
    assert (await card(sessionmaker, USER_ID, "closed")).id == opened.id


async def test_the_ordinary_command_works_for_a_pilot_and_leaves_an_input(
    client: Chatter, bot: Bot, sessionmaker: async_sessionmaker
) -> None:
    await switch_on(sessionmaker)
    await client.say("/start")
    await client.say("/buyvideos")
    assert ORDINARY in client.buttons() and widgets(bot) == []
    await client.press("✍️ Своё количество")  # an unfinished input...
    await client.say("/buyvideos")  # ...is left by the command
    assert ORDINARY in client.buttons()
    await client.say("3")
    assert "Выберите количество" not in client.text() and "3 видео" not in client.text()


async def test_a_refusal_of_sendwidget_shows_the_ordinary_screen(
    client: Chatter, bot: Bot, sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    assert isinstance(bot.session, RecordingSession)
    make_request = bot.session.make_request

    async def refuse(b: Bot, method: TelegramMethod, timeout: int | None = None):
        if isinstance(method, SendWidget):
            raise TelegramBadRequest(method, "WIDGET_INVALID")
        return await make_request(b, method, timeout)

    monkeypatch.setattr(bot.session, "make_request", refuse)
    await switch_on(sessionmaker)
    await tap(client)
    assert ORDINARY in client.buttons()
    assert await count_cards(sessionmaker) == 0  # nothing was sent: no card is left behind


async def test_a_lost_answer_of_sendwidget_is_never_sent_again(
    client: Chatter, bot: Bot, sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    assert isinstance(bot.session, RecordingSession)
    make_request = bot.session.make_request
    tries: list[int] = []

    async def lost(b: Bot, method: TelegramMethod, timeout: int | None = None):
        if isinstance(method, SendWidget):
            tries.append(1)
            raise TelegramNetworkError(method, "timeout")
        return await make_request(b, method, timeout)

    monkeypatch.setattr(bot.session, "make_request", lost)
    await switch_on(sessionmaker)
    await tap(client)
    assert ORDINARY in client.buttons() and len(tries) == 1
    assert await count_cards(sessionmaker, "uncertain") == 1


async def test_an_admin_editing_the_screens_sees_the_ordinary_one(
    admin: Chatter, bot: Bot, sessionmaker: async_sessionmaker
) -> None:
    await switch_on(sessionmaker, pilot=(ADMIN_ID,))
    await admin.say("/start")
    await admin.tap(BUY)
    assert ORDINARY in admin.buttons() and widgets(bot) == []


async def test_nothing_to_sell_shows_the_waiting_screen_not_a_card(
    client: Chatter, bot: Bot, sessionmaker: async_sessionmaker
) -> None:
    async with sessionmaker() as session:
        await session.execute(delete(VideoLink))
        await session.commit()
    await switch_on(sessionmaker)
    await tap(client)
    assert "Скоро будет" in client.text() and widgets(bot) == []


async def test_the_card_can_be_opened_again_from_an_old_one(
    client: Chatter, bot: Bot, sessionmaker: async_sessionmaker
) -> None:
    old = await open_card(client, sessionmaker)
    await client.say("/buyvideos")  # leaves the card
    reopened = await ask(client.dp, bot, "v1:n", message_id=old.message_id or 0)
    assert reopened["s"] == "old"
    assert len(widgets(bot)) == 2 and await count_cards(sessionmaker, "active") == 1
