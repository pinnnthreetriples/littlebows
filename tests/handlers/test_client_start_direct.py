"""«/start» of a site guest, the player's own screens and a post of a channel, called straight."""

from types import SimpleNamespace
from typing import Any

import pytest
from aiogram import Bot
from aiogram.methods import DeleteMessage
from aiogram.types import CallbackQuery, Chat, Message, Video
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.handlers import ui
from shop_bot.handlers.channel import on_channel_post
from shop_bot.handlers.context import Ctx
from shop_bot.handlers.user import premium, start, tries, videos
from shop_bot.repos.uow import Uow
from shop_bot.services import web_guests
from shop_bot.services.channel_posts import CHANNEL_KEY, PREMIUM_CHANNEL
from shop_bot.services.live_screen import SLOTS
from shop_bot.services.render import Rendered
from tests.handlers.direct_ctx import calls, direct, person, typed
from tests.handlers.harness import ADMIN_ID, TEST_TOKEN, USER_ID
from tests.handlers.harness_calls import as_plain
from tests.unit.premium_fakes import MAIN, PREMIUM
from tests.unit.stars_fakes import archive


@pytest.fixture
def config() -> Settings:
    return Settings(bot_token=TEST_TOKEN, admin_ids=frozenset({ADMIN_ID}), auto_translate=False)


def _data(ctx: Ctx) -> dict[str, Any]:
    return {
        "bot": ctx.bot,
        "uow": ctx.uow,
        "state": ctx.state,
        "config": ctx.config,
        "edit_mode": False,
        "sessionmaker": ctx.maker,
        "stars": ctx.stars,
    }


def _sent(bot: Bot) -> list[str]:
    """The texts of the messages sent, a rich message read as the plain text it shows."""
    shown = (as_plain(c) for c in bot.session.calls if type(c).__name__.startswith("Send"))
    return [screen.text or "" for screen in shown]


class Side:
    def __init__(self) -> None:
        self.moved: list[tuple[int, int]] = []

    async def adopted(self, _bot: Bot, guest: int, user: int) -> None:
        self.moved.append((guest, user))


async def _guest(maker: async_sessionmaker) -> int:
    async with maker() as session:
        uow = Uow(session)
        guest_id = await web_guests.new_guest(uow)
        await uow.commit()
    return guest_id


async def _speaking(maker: async_sessionmaker) -> None:
    async with maker() as session:
        uow = Uow(session)
        await uow.users.touch(USER_ID, "tester", "Игрок", None)
        user = await uow.users.get(USER_ID)
        assert user is not None
        user.lang = "ru"
        await uow.commit()


def _link(guest_id: int, prefix: str = web_guests.PREFIX) -> str:
    url = web_guests.adopt_link("shop_test_bot", TEST_TOKEN, guest_id, prefix=prefix)
    return url.split("start=", 1)[1]


async def test_the_guests_account_moves_into_the_telegram_one_and_the_menu_opens(
    sessionmaker: async_sessionmaker, config: Settings, bot: Bot, monkeypatch: pytest.MonkeyPatch
) -> None:
    await _speaking(sessionmaker)
    guest_id = await _guest(sessionmaker)
    side = Side()
    monkeypatch.setattr(web_guests, "_web", side)
    async with direct(sessionmaker, config, bot, USER_ID) as ctx:
        await start._adopt(typed(bot, "/start", USER_ID), _data(ctx), _link(guest_id))
    assert side.moved == [(guest_id, USER_ID)]
    assert any(text.startswith("Выбери раздел") for text in _sent(bot))
    async with sessionmaker() as session:
        assert await Uow(session).users.get(guest_id) is None


async def test_a_third_guest_is_told_it_stays_on_the_site(
    sessionmaker: async_sessionmaker, config: Settings, bot: Bot
) -> None:
    await _speaking(sessionmaker)
    guests = [await _guest(sessionmaker) for _ in range(web_guests.MAX_GUESTS + 1)]
    for guest_id in guests:
        async with direct(sessionmaker, config, bot, USER_ID) as ctx:
            await start._adopt(typed(bot, "/start", USER_ID), _data(ctx), _link(guest_id))
    assert not any(text.startswith("Выбери раздел") for text in _sent(bot)[-1:])
    async with sessionmaker() as session:
        assert await Uow(session).users.get(guests[-1]) is not None


async def test_play_from_the_site_takes_the_guest_and_opens_the_play_screen(
    sessionmaker: async_sessionmaker, config: Settings, bot: Bot, monkeypatch: pytest.MonkeyPatch
) -> None:
    await _speaking(sessionmaker)
    guest_id = await _guest(sessionmaker)
    side = Side()
    monkeypatch.setattr(web_guests, "_web", side)
    link = _link(guest_id, web_guests.PLAY_PREFIX)
    async with direct(sessionmaker, config, bot, USER_ID) as ctx:
        await start._open_web_play(typed(bot, "/start", USER_ID), _data(ctx), link)
    assert side.moved == [(guest_id, USER_ID)]
    assert _sent(bot)


async def test_a_buyer_sees_the_tries_on_the_account_under_the_packs(
    sessionmaker: async_sessionmaker, config: Settings, bot: Bot
) -> None:
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.users.touch(USER_ID, None, "Игрок", None)
        await uow.users.add_tries(USER_ID, 3, bonus=False, kind="buy")
        await uow.commit()
    async with direct(
        sessionmaker, config.model_copy(update={"webapp_url": ""}), bot, USER_ID
    ) as ctx:
        screen = await tries.tries_view(ctx)
    assert screen.text.endswith("Попыток на счёте: 3")


async def test_premium_sales_on_with_no_offers_say_sold_out(
    sessionmaker: async_sessionmaker, config: Settings, bot: Bot
) -> None:
    async with sessionmaker() as session:
        await Uow(session).settings.set("premium_sales", "1")
        await Uow(session).commit()
    async with direct(sessionmaker, config, bot, USER_ID) as ctx:
        empty = await premium.empty_view(ctx)
        entry = await premium.entry_view(ctx)
    assert entry.text == empty.text


async def test_without_premium_the_videos_button_opens_the_counts_with_back_to_the_menu(
    sessionmaker: async_sessionmaker, config: Settings, bot: Bot
) -> None:
    await archive(sessionmaker)
    async with sessionmaker() as session:
        await Uow(session).settings.set("premium_sales", "0")
        await Uow(session).commit()
    async with direct(sessionmaker, config, bot, USER_ID) as ctx:
        screen = await videos.videos_view(ctx)
    callbacks = [spec.callback for line in screen.rows for spec in line]
    assert videos.MAIN in callbacks and videos.CHOOSER not in callbacks
    assert any("видео" in (spec.text or "") for line in screen.rows for spec in line)


async def test_a_button_under_a_pinned_notice_opens_the_screen_as_a_new_message(
    sessionmaker: async_sessionmaker, config: Settings, bot: Bot
) -> None:
    await SLOTS.pin(USER_ID, 500)
    notice = Message(
        message_id=500, date=typed(bot, "x").date, chat=Chat(id=USER_ID, type="private")
    )
    query = CallbackQuery(
        id="q", from_user=person(USER_ID), chat_instance="ci", data="x", message=notice
    ).as_(bot)
    async with direct(sessionmaker, config, bot, USER_ID) as ctx:
        await ui.show(query, Rendered("Новый экран"), ctx)
    assert "Новый экран" in _sent(bot)
    assert not calls(bot, "EditMessageText") and not calls(bot, "DeleteMessage")


async def test_a_typed_message_that_is_pinned_stays_when_the_hint_comes(
    bot: Bot,
) -> None:
    await SLOTS.pin(USER_ID, 5)
    await ui.reply_hint(typed(bot, "x", USER_ID), "Подсказка")
    assert "Подсказка" in _sent(bot)
    assert not [c for c in bot.session.calls if isinstance(c, DeleteMessage)]


def _post(chat_id: str, number: int, unique: str) -> SimpleNamespace:
    video = Video(file_id=f"file-{unique}", file_unique_id=unique, width=1, height=1, duration=1)
    chat = Chat(id=int(chat_id), type="channel", title="Канал")
    return SimpleNamespace(chat=chat, message_id=number, video=video, document=None)


async def _connect(maker: async_sessionmaker) -> None:
    async with maker() as session:
        uow = Uow(session)
        await uow.settings.set(CHANNEL_KEY, MAIN)
        await uow.settings.set(PREMIUM_CHANNEL, PREMIUM)
        await uow.commit()


async def test_a_post_that_replaced_its_media_is_ignored_and_not_announced(
    sessionmaker: async_sessionmaker, config: Settings, bot: Bot
) -> None:
    await _connect(sessionmaker)
    for unique in ("first", "second"):
        async with sessionmaker() as session:
            await on_channel_post(_post(MAIN, 42, unique), Uow(session), bot, config)
    assert len(_sent(bot)) == 1  # only the first post was told to the admins
    async with sessionmaker() as session:
        assert await Uow(session).videos.count() == 1


async def test_a_premium_file_reposted_into_the_main_channel_stays_out_of_the_archive(
    sessionmaker: async_sessionmaker, config: Settings, bot: Bot
) -> None:
    await _connect(sessionmaker)
    for channel, number in ((PREMIUM, 7), (MAIN, 8)):
        async with sessionmaker() as session:
            await on_channel_post(_post(channel, number, "same"), Uow(session), bot, config)
    async with sessionmaker() as session:
        assert await Uow(session).videos.count() == 0
