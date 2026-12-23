"""Website Mini App sessions are read-only previews that route players to Telegram."""

from datetime import datetime

import pytest
from aiogram import Dispatcher
from aiogram.types import CallbackQuery, Chat, InlineKeyboardMarkup, Message, Update
from aiogram.types import User as TgUser
from aiohttp.test_utils import TestClient
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.shop import User
from shop_bot.repos.uow import Uow
from shop_bot.services.games.new_game import SWITCH
from shop_bot.services.identity import GUEST_MIN
from shop_bot.services.web_guests import MAX_GUESTS, PLAY_PREFIX, PLAY_START, adopt_link
from shop_bot.webapp.keys import BOT
from tests.handlers.harness import TEST_TOKEN
from tests.webapp.conftest import PLAYER, auth, open_game
from tests.webapp.contract_shapes import check
from tests.webchat.conftest import BUYER, SITE
from tests.webchat.test_takeover import _dcs, _games, _guest, _signed_in, _telegram


@pytest.fixture
def site_config() -> Settings:
    return Settings(bot_token=TEST_TOKEN, webapp_url=SITE)


def _sent_to(calls: list, chat_id: int) -> list:
    return [c for c in calls if getattr(c, "chat_id", None) == chat_id]


def _last_buttons(calls: list, chat_id: int) -> list:
    sent = _sent_to(calls, chat_id)
    for call in reversed(sent):
        markup = getattr(call, "reply_markup", None)
        if isinstance(markup, InlineKeyboardMarkup):
            return [btn for row in markup.inline_keyboard for btn in row]
    return []


async def _enable_wheel(maker: async_sessionmaker) -> None:
    await open_game(maker)
    async with maker() as session:
        uow = Uow(session)
        await uow.settings.set(SWITCH, "1")
        await uow.commit()


async def _pick_lang(dp: Dispatcher, site: TestClient, user_id: int, code: str = "ru") -> None:
    query = CallbackQuery(
        id="lang-q",
        from_user=TgUser(id=user_id, is_bot=False, first_name="Таня"),
        chat_instance="ci",
        data=f"lg:{code}",
        message=Message(
            message_id=2,
            date=datetime.now(),
            chat=Chat(id=user_id, type="private"),
            text="lang",
        ),
    )
    await dp.feed_update(site.app[BOT], Update(update_id=2, callback_query=query))


async def test_state_and_post_gate_for_site_sessions(
    site: TestClient, sessionmaker: async_sessionmaker
) -> None:
    await _enable_wheel(sessionmaker)
    session = await _signed_in(site, sessionmaker, BUYER)
    site_headers = _dcs(await _games(site, session))
    state = await (await site.get("/api/state", headers=site_headers)).json()
    tg_only = state["telegram_only"]
    assert f"?start={PLAY_START}" in tg_only["url"]
    assert tg_only["support_url"].startswith("https://")
    check(tg_only, "TelegramOnly")

    tg_state = await (await site.get("/api/state", headers=auth(PLAYER))).json()
    assert "telegram_only" not in tg_state

    guest_session, _ = await _guest(site)
    guest_headers = _dcs(await _games(site, guest_session))
    guest_state = await (await site.get("/api/state", headers=guest_headers)).json()
    start_param = guest_state["telegram_only"]["url"].split("?start=", 1)[1]
    assert start_param.startswith(PLAY_PREFIX) and len(start_param) <= 64

    for path in (
        "/api/play",
        "/api/room/spin",
        "/api/room/enter",
        "/api/withdraw",
        "/api/wallet/topup",
        "/api/tries/buy",
    ):
        resp = await site.post(path, headers=site_headers, json={"request_id": "site-block-1"})
        assert resp.status == 403, path
        assert (await resp.json())["error"] == "telegram_only", path


async def test_start_play_sends_rich_web_play_screen(
    site: TestClient, site_dp: Dispatcher, sessionmaker: async_sessionmaker
) -> None:
    await _enable_wheel(sessionmaker)
    user_id = 6091
    async with sessionmaker() as session:
        uow = Uow(session)
        uow.add(User(id=user_id, first_name="Аня", lang="ru", welcomed=True))
        await uow.commit()
    calls = site.app[BOT].session.calls
    before = len(calls)
    await _telegram(site_dp, site, user_id, f"/start {PLAY_START}")
    buttons = _last_buttons(calls[before:], user_id)
    assert buttons and buttons[0].web_app is not None
    assert buttons[0].style == "success"


async def test_new_user_start_play_asks_language_then_opens_web_play(
    site: TestClient, site_dp: Dispatcher, sessionmaker: async_sessionmaker
) -> None:
    await _enable_wheel(sessionmaker)
    new_user = 6092
    calls = site.app[BOT].session.calls
    before = len(calls)
    await _telegram(site_dp, site, new_user, f"/start {PLAY_START}")
    first = _last_buttons(calls[before:], new_user)
    assert any(b.callback_data == "lg:ru" for b in first)

    after_lang = len(calls)
    await _pick_lang(site_dp, site, new_user, "ru")
    buttons = _last_buttons(calls[after_lang:], new_user)
    assert buttons and buttons[0].web_app is not None
    assert buttons[0].style == "success"


async def test_play_web_merges_source_ends_on_play_and_ignores_max_guests(
    site: TestClient, site_dp: Dispatcher, sessionmaker: async_sessionmaker
) -> None:
    await _enable_wheel(sessionmaker)
    user_id = 6093
    guest_ids: list[int] = []
    for idx in range(MAX_GUESTS + 1):
        gid = GUEST_MIN + idx + 1
        guest_ids.append(gid)
        async with sessionmaker() as session:
            uow = Uow(session)
            if idx == 0:
                uow.add(User(id=user_id, first_name="Аня", lang="ru", welcomed=True, source=None))
            uow.add(User(id=gid, first_name="", source=f"ad_{idx}"))
            await uow.web_chat.add_guest(gid)
            await uow.commit()
    calls = site.app[BOT].session.calls
    for gid in guest_ids:
        link = adopt_link("shopbot", TEST_TOKEN, gid, prefix=PLAY_PREFIX)
        start = link.split("?start=", 1)[1]
        before = len(calls)
        await _telegram(site_dp, site, user_id, f"/start {start}")
        sent = [
            c
            for c in _sent_to(calls[before:], user_id)
            if type(c).__name__ in ("SendMessage", "SendRichMessage")
        ]
        assert sent
        inline_btns = _last_buttons(sent, user_id)
        assert inline_btns and inline_btns[0].web_app is not None
        assert inline_btns[0].style == "success"
        all_urls = [b.url for b in inline_btns if getattr(b, "url", None)]
        assert not any("#login=" in u for u in all_urls)
    async with sessionmaker() as session:
        user = await Uow(session).users.get(user_id)
    assert user is not None and user.source == "ad_0"
