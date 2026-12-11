"""Only the custom emoji the bot has shown on the site are fetched and drawn (store.py): any other
id is 404 at once, costs no call to Telegram and no try of anyone's limit."""

from typing import Any

import pytest
from aiogram.types import (
    InlineKeyboardButton,
    InlineKeyboardMarkup,
    KeyboardButton,
    MessageEntity,
    ReplyKeyboardMarkup,
)
from sqlalchemy import text

from shop_bot.services.seed_buttons import BACK_ICON
from shop_bot.webchat import bodies, store
from shop_bot.webchat.keys import CHAT, EMOJI_ASKS
from shop_bot.webchat.store import ChatStore
from tests.webchat.conftest import WEB_USER, Web
from tests.webchat.test_driver import _button
from tests.webchat.test_emoji import ANIMATED, PICTURE, VIDEO, EmojiTelegram, custom, served

STRANGER = "5368324170671202286"  # an emoji of someone else's pack


@pytest.fixture
def telegram() -> EmojiTelegram:
    return EmojiTelegram()


@pytest.fixture
async def site(sessionmaker, tmp_path, monkeypatch: pytest.MonkeyPatch, telegram):
    async with served(sessionmaker, tmp_path, monkeypatch, telegram, known=False) as client:
        yield client


async def test_an_emoji_the_bot_never_showed_costs_nothing(site, telegram) -> None:
    asks = site.app[EMOJI_ASKS]
    for emoji_id in (STRANGER, PICTURE):
        answer = await site.get(custom(emoji_id))
        assert answer.status == 404 and answer.headers["Cache-Control"] == "no-store"
    assert telegram.calls == []  # no sticker asked, no file downloaded
    assert len(asks._all) == 0 and asks._seen == {}  # nobody's limit used up


def _texted(emoji_id: str) -> dict[str, Any]:
    entity = MessageEntity(type="custom_emoji", offset=0, length=2, custom_emoji_id=emoji_id)
    return bodies.text_body("🙂", [entity], None)


def _pressable(emoji_id: str) -> dict[str, Any]:
    button = InlineKeyboardButton(text="Назад", callback_data="back", icon_custom_emoji_id=emoji_id)
    return bodies.text_body("…", None, InlineKeyboardMarkup(inline_keyboard=[[button]]))


async def test_what_the_bot_sends_is_served_from_then_on(site, telegram) -> None:
    chat = site.app[CHAT]
    assert (await site.get(custom(PICTURE))).status == 404
    await chat.send(WEB_USER, _texted(PICTURE))  # an emoji in a text
    message_id = await chat.send(WEB_USER, bodies.text_body("…", None, None))
    await chat.edit(WEB_USER, message_id, lambda _body: _pressable(VIDEO))  # a button's icon
    key = KeyboardButton(text="Меню", icon_custom_emoji_id=ANIMATED)  # a key's icon
    await chat.keyboard(WEB_USER, bodies.keyboard(ReplyKeyboardMarkup(keyboard=[[key]])))
    for emoji_id in (PICTURE, VIDEO, ANIMATED):
        assert (await site.get(custom(emoji_id))).status == 200
    assert (await site.get(custom(STRANGER))).status == 404
    assert sorted(i for ids in telegram.asked() for i in ids) == sorted([PICTURE, VIDEO, ANIMATED])


async def test_the_bots_own_screens_send_known_emoji(web: Web) -> None:
    ops = await web.driver.say(web.user(), "/start")
    ops += await web.driver.press(web.user(), *_button(ops, "🇷🇺 Русский")) or []
    ops += await web.driver.say(web.user(), "💎 Полный доступ")
    shown = [op["body"] for op in ops if op["op"] == "msg"]
    found = set().union(*(bodies.emoji_of(body) for body in shown))
    assert BACK_ICON in found  # the back button's premium arrow
    for emoji_id in found:
        assert await web.store.knows(emoji_id)
    assert not await web.store.knows(STRANGER)


async def test_what_was_shown_before_is_known_after_a_restart(tmp_path) -> None:
    url = f"sqlite+aiosqlite:///{tmp_path / 'web.db'}"
    before = ChatStore(url)
    await before.add(WEB_USER, _texted(PICTURE))
    await before.add(WEB_USER, _pressable(VIDEO))
    await before.set_keyboard(WEB_USER, [[{"text": "Меню", "icon": ANIMATED}]])
    async with before._engine.begin() as conn:  # a database from before the table
        await conn.execute(text("DROP TABLE web_emoji"))
    await before.close()
    after = ChatStore(url)
    assert [await after.knows(i) for i in (PICTURE, VIDEO, ANIMATED, STRANGER)] == [
        True,
        True,
        True,
        False,
    ]
    await after.close()
    again = ChatStore(url)  # read from the table now
    assert await again.knows(VIDEO)
    await again.close()


async def test_the_list_is_bounded_and_a_sent_emoji_comes_back(tmp_path, monkeypatch) -> None:
    monkeypatch.setattr(store, "EMOJI_KEEP", 2)
    kept = ChatStore(f"sqlite+aiosqlite:///{tmp_path / 'web.db'}")
    await kept.note_emoji(["1", "x", "2" * 21])  # what is no id is not noted
    await kept.note_emoji(["2"])
    await kept.note_emoji(["3"])
    assert [await kept.knows(i) for i in ("1", "2", "3")] == [False, True, True]
    await kept.add(WEB_USER, _texted("1"))  # shown again
    assert [await kept.knows(i) for i in ("1", "2", "3")] == [True, False, True]
    await kept.close()
