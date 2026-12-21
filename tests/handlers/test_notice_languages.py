"""Notifications speak the customer's language: the text, its buttons and the promo lines."""

from datetime import timedelta

from aiogram import Bot
from aiogram.methods import SendMessage, SendRichMessage
from aiogram.types import InlineKeyboardMarkup
from sqlalchemy import update
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.notices import AutoNotice
from shop_bot.db.models.shop import User
from shop_bot.repos.uow import Uow
from shop_bot.services.i18n import using
from shop_bot.services.lifetime import utc_now
from shop_bot.services.notices import run_notices
from shop_bot.services.notices.lines import line_text, set_line
from shop_bot.services.notices.rules import create, switch
from tests.handlers.harness import USER_ID, RecordingSession
from tests.handlers.harness_calls import as_plain

OTHER_ID = USER_ID + 1


async def _setup(sessionmaker: async_sessionmaker, langs: dict[int, str | None]) -> int:
    async with sessionmaker() as session:
        uow = Uow(session)
        notice = await create(uow)
        switch(notice, utc_now() - timedelta(days=1))
        joined = utc_now() - timedelta(minutes=31)
        for user_id, lang in langs.items():
            session.add(User(id=user_id, first_name="Тест", lang=lang))
            await session.flush()
            await session.execute(update(User).where(User.id == user_id).values(created_at=joined))
        await uow.commit()
        return notice.id


async def _sent(sessionmaker: async_sessionmaker, bot: Bot, config: Settings) -> dict[int, str]:
    async with sessionmaker() as session:
        await run_notices(Uow(session), bot, config)
    assert isinstance(bot.session, RecordingSession)
    calls = [c for c in bot.session.calls if isinstance(c, SendMessage | SendRichMessage)]
    return {int(c.chat_id): as_plain(c).text for c in calls} | {
        -int(c.chat_id): _labels(c) for c in calls
    }


def _labels(call: SendMessage | SendRichMessage) -> str:
    markup = call.reply_markup
    assert isinstance(markup, InlineKeyboardMarkup)
    return " | ".join(b.text for row in markup.inline_keyboard for b in row)


async def test_each_customer_gets_it_in_their_language(sessionmaker, bot, config) -> None:
    await _setup(sessionmaker, {USER_ID: "de", OTHER_ID: None})
    sent = await _sent(sessionmaker, bot, config)
    assert "50% Rabatt" in sent[USER_ID]
    assert "🎟 Ihr Promocode:" in sent[USER_ID]
    assert "⏳ Läuft ab in: 24:00:00" in sent[USER_ID]
    assert "🎬 Videos kaufen" in sent[-USER_ID]
    assert "скидка 50%" in sent[OTHER_ID]  # no language chosen: the Russian base
    assert "🎟 Ваш промокод:" in sent[OTHER_ID]
    assert "🎬 Купить видео" in sent[-OTHER_ID]


async def test_discount_follows_the_setting_in_every_language(sessionmaker, bot, config) -> None:
    langs = {USER_ID + i: lang for i, lang in enumerate(["de", "fr", "tr", "ar", "en"])}
    notice_id = await _setup(sessionmaker, langs)
    async with sessionmaker() as session:
        notice = await session.get(AutoNotice, notice_id)
        assert notice is not None
        notice.promo_value = 20
        await session.commit()
    sent = await _sent(sessionmaker, bot, config)
    for user_id in langs:
        assert "20%" in sent[user_id] and "50" not in sent[user_id].splitlines()[0]
        assert "{discount}" not in sent[user_id]


async def test_admin_lines_win_over_the_shipped_ones(sessionmaker, bot, config) -> None:
    notice_id = await _setup(sessionmaker, {USER_ID: "de", OTHER_ID: "fr"})
    async with sessionmaker() as session:
        notice = await session.get(AutoNotice, notice_id)
        assert notice is not None
        set_line(notice, "code_line", "Код: {code}", [])  # the Russian line, rewritten
        with using("de"):
            set_line(notice, "timer_line", "Nur noch {time}!", [])
            assert line_text(notice, "timer_line") == ("Nur noch {time}!", [])
        assert line_text(notice, "timer_line")[0] == "⏳ Сгорит через: {time}"
        await session.commit()
    sent = await _sent(sessionmaker, bot, config)
    assert "Nur noch 24:00:00!" in sent[USER_ID]
    assert "Код: " in sent[USER_ID]  # rewritten in Russian only: no translation to show
    assert "⏳ Expire dans : 24:00:00" in sent[OTHER_ID]
