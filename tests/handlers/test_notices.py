"""Automatic notifications: who gets them, when, once, and the promo code with its timer."""

from datetime import timedelta

import pytest
from aiogram import Bot
from aiogram.exceptions import TelegramForbiddenError
from aiogram.methods import EditMessageText, SendMessage
from aiogram.types import MessageEntity
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.notices import AutoNotice, NoticeSend
from shop_bot.db.models.shop import Order, PromoCode, User
from shop_bot.repos.uow import Uow
from shop_bot.services.errors import Notice
from shop_bot.services.lifetime import utc_now
from shop_bot.services.notices import run_notices
from shop_bot.services.notices.rules import create, local, switch
from shop_bot.services.promo import check_code
from tests.handlers.harness import ADMIN_ID, USER_ID, Chatter, RecordingSession


async def _rule(sessionmaker: async_sessionmaker, **changes: object) -> int:
    async with sessionmaker() as session:
        uow = Uow(session)
        notice = await create(uow)
        switch(notice, utc_now() - timedelta(days=1))
        for name, value in changes.items():
            setattr(notice, name, value)
        await uow.settings.set("promo_enabled", "1")
        await uow.commit()
        return notice.id


async def _joined(sessionmaker: async_sessionmaker, minutes_ago: int, user_id: int = USER_ID):
    async with sessionmaker() as session:
        moment = utc_now() - timedelta(minutes=minutes_ago)
        if await session.get(User, user_id) is None:
            session.add(User(id=user_id, first_name="Тест"))
            await session.flush()
        await session.execute(update(User).where(User.id == user_id).values(created_at=moment))
        await session.commit()


async def _tick(sessionmaker: async_sessionmaker, bot: Bot, config: Settings) -> None:
    async with sessionmaker() as session:
        await run_notices(Uow(session), bot, config)


def _sends(bot: Bot, chat_id: int = USER_ID) -> list[SendMessage]:
    assert isinstance(bot.session, RecordingSession)
    return [c for c in bot.session.calls if isinstance(c, SendMessage) and c.chat_id == chat_id]


def _edits(bot: Bot) -> list[EditMessageText]:
    assert isinstance(bot.session, RecordingSession)
    return [c for c in bot.session.calls if isinstance(c, EditMessageText)]


async def _send_row(sessionmaker: async_sessionmaker) -> NoticeSend:
    async with sessionmaker() as session:
        row = await session.scalar(select(NoticeSend))
        assert row is not None
        return row


async def test_newcomer_gets_the_code_once_after_the_delay(sessionmaker, bot, config) -> None:
    await _rule(sessionmaker)
    await _joined(sessionmaker, 10)
    await _tick(sessionmaker, bot, config)
    assert _sends(bot) == []  # 10 minutes in, 30 are needed
    await _joined(sessionmaker, 31)
    await _tick(sessionmaker, bot, config)
    await _tick(sessionmaker, bot, config)
    (sent,) = _sends(bot)
    assert "скидка 50%" in sent.text
    assert "⏳ Сгорит через: 24:00:00" in sent.text  # seconds tick at first
    (code,) = [e for e in sent.entities or [] if e.type == "code"]
    promo_code = sent.text.encode("utf-16-le")[code.offset * 2 : (code.offset + code.length) * 2]
    assert promo_code.decode("utf-16-le").startswith("NEW")
    async with sessionmaker() as session:
        uow = Uow(session)
        promo = await session.scalar(select(PromoCode).where(PromoCode.owner_id == USER_ID))
        assert promo is not None and promo.value == 50 and promo.max_uses == 1
        now = local(utc_now() + timedelta(hours=3), config.tz)
        assert (await check_code(uow, promo.code, USER_ID, now)).value == 50
        try:
            await check_code(uow, promo.code, USER_ID + 1, now)
            raise AssertionError("someone else's personal code was accepted")
        except Notice as notice:
            assert "нет" in str(notice)


async def test_text_says_the_discount_the_code_gives(sessionmaker, bot, config) -> None:
    await _rule(sessionmaker, promo_value=20)
    await _joined(sessionmaker, 31)
    await _tick(sessionmaker, bot, config)
    (sent,) = _sends(bot)
    assert "скидка 20% на первую" in sent.text and "50%" not in sent.text
    assert "{discount}" not in sent.text
    async with sessionmaker() as session:
        promo = await session.scalar(select(PromoCode).where(PromoCode.owner_id == USER_ID))
        assert promo is not None and promo.value == 20


async def test_fixed_discount_is_written_in_dollars(sessionmaker, bot, config) -> None:
    await _rule(sessionmaker, promo_kind="fixed", promo_value=5)
    await _joined(sessionmaker, 31)
    await _tick(sessionmaker, bot, config)
    (sent,) = _sends(bot)
    assert "скидка $5 на первую" in sent.text


def _order(user_id: int) -> Order:
    return Order(user_id=user_id, product_name="v", price_cents=1, total_cents=1, status="done")


async def test_buyers_old_users_and_admins_get_nothing(sessionmaker, bot, config) -> None:
    await _rule(sessionmaker)
    await _joined(sessionmaker, 60)
    await _joined(sessionmaker, 60, ADMIN_ID)
    await _joined(sessionmaker, 3 * 24 * 60, 777)  # was there before the rule was switched on
    async with sessionmaker() as session:
        session.add(_order(USER_ID))
        await session.commit()
    await _tick(sessionmaker, bot, config)
    assert _sends(bot) == [] and _sends(bot, ADMIN_ID) == [] and _sends(bot, 777) == []


async def test_all_users_audience_and_no_conditions(sessionmaker, bot, config) -> None:
    await _rule(sessionmaker, audience="all", since=None, stop_on=[], promo_value=0)
    await _joined(sessionmaker, 3 * 24 * 60, 777)
    async with sessionmaker() as session:
        session.add(_order(777))
        await session.commit()
    await _tick(sessionmaker, bot, config)
    (sent,) = _sends(bot, 777)
    assert "промокод" in sent.text and "{code}" not in sent.text
    assert (await _send_row(sessionmaker)).status == "done"


async def test_minute_timer_runs_then_the_code_burns(sessionmaker, bot, config) -> None:
    await _rule(sessionmaker, fast_first=0, fast_last=0)  # never every second: all on this job
    await _joined(sessionmaker, 31)
    await _tick(sessionmaker, bot, config)
    async with sessionmaker() as session:
        await session.execute(
            update(NoticeSend).values(expires_at=utc_now() + timedelta(minutes=90, seconds=5))
        )
        await session.commit()
    await _tick(sessionmaker, bot, config)
    assert "⏳ Сгорит через: 01:31:00" in _edits(bot)[-1].text
    await _tick(sessionmaker, bot, config)
    assert len(_edits(bot)) == 1  # nothing new to show, nothing edited
    async with sessionmaker() as session:
        await session.execute(update(NoticeSend).values(expires_at=utc_now()))
        await session.commit()
    await _tick(sessionmaker, bot, config)
    assert "⌛️ Срок промокода истёк." in _edits(bot)[-1].text
    assert "{code}" not in _edits(bot)[-1].text
    assert (await _send_row(sessionmaker)).status == "done"


async def test_used_code_is_shown_as_used(sessionmaker, bot, config) -> None:
    await _rule(sessionmaker, fast_first=0, fast_last=0)
    await _joined(sessionmaker, 31)
    await _tick(sessionmaker, bot, config)
    async with sessionmaker() as session:
        await session.execute(update(PromoCode).values(uses=1))
        await session.commit()
    await _tick(sessionmaker, bot, config)
    assert "✅ Промокод использован" in _edits(bot)[-1].text


async def test_buttons_under_the_notification_keep_it(sessionmaker, bot, config, client) -> None:
    await _rule(sessionmaker)
    await client.say("/start")
    await _joined(sessionmaker, 31)
    await _tick(sessionmaker, bot, config)
    notification = _sends(bot)[-1]
    client.last = client.session._message_for(notification)
    before = len(_edits(bot))
    await client.press("🎟 Ввести промокод")
    assert "Отправьте промокод" in client.text()
    edited = [e.message_id for e in _edits(bot)[before:]]
    assert client.session.sent_ids[id(notification)] not in edited


async def test_blocked_user_fails_once_and_the_code_is_off(
    sessionmaker, bot, config, monkeypatch: pytest.MonkeyPatch
) -> None:
    assert isinstance(bot.session, RecordingSession)
    original = bot.session.make_request

    async def refuse(bot_, method, timeout=None):
        if isinstance(method, SendMessage) and method.chat_id == USER_ID:
            raise TelegramForbiddenError(method=method, message="blocked")
        return await original(bot_, method, timeout)

    monkeypatch.setattr(bot.session, "make_request", refuse)
    await _rule(sessionmaker)
    await _joined(sessionmaker, 31)
    await _tick(sessionmaker, bot, config)
    await _tick(sessionmaker, bot, config)
    async with sessionmaker() as session:
        user = await session.get(User, USER_ID)
        promo = await session.scalar(select(PromoCode).where(PromoCode.owner_id == USER_ID))
        assert user is not None and user.blocked
        assert promo is not None and not promo.active
    assert (await _send_row(sessionmaker)).status == "failed"


async def test_switched_off_rule_is_silent(sessionmaker, bot, config) -> None:
    notice_id = await _rule(sessionmaker)
    async with sessionmaker() as session:
        notice = await session.get(AutoNotice, notice_id)
        assert notice is not None
        notice.enabled = False
        await session.commit()
    await _joined(sessionmaker, 31)
    await _tick(sessionmaker, bot, config)
    assert _sends(bot) == []


async def test_admin_sets_up_a_notification(admin: Chatter, sessionmaker) -> None:
    await admin.say("/admin")
    await admin.press("🔔 Уведомления")
    await admin.press("➕ Новое уведомление")
    assert "⏸ Выключено" in admin.text() and "Через 30 мин" in admin.text()
    await admin.press("⏱ Через")
    await admin.say("сто")
    await admin.say("7д")
    assert "⏱ Через: 7 д" in admin.buttons()
    await admin.press("🎟 Скидка")
    await admin.say("150")
    await admin.say("40")
    await admin.press("👥 Кому")
    assert "всем пользователям" in admin.text()
    await admin.press("✅ покупка")
    assert "▫️ покупка" in admin.buttons()
    await admin.press("▫️ покупка")
    await admin.press("Скидка в %")
    assert "$40" in admin.text()
    assert "секунды идут первые 10 мин" in admin.text()
    await admin.press("⚡ Сек. в начале")
    await admin.say("90")
    await admin.say("5")
    assert "⚡ Сек. в начале: 5 мин" in admin.buttons()
    await admin.press("⏳ Таймер")
    assert "Таймер не показывается" in admin.text()
    await admin.press("🔤 Начало кода")
    await admin.say("vip")
    assert "VIP7K2QXP" in admin.text()
    await admin.press("📝 Строки про промокод")
    await admin.press("✏️ Строка с кодом")
    await admin.say("Код без кода")
    star = MessageEntity(type="custom_emoji", offset=0, length=2, custom_emoji_id="5409")
    await admin.say("⭐ Ваш код: {code}", [star])
    assert "⭐ Ваш код: {code}" in admin.text()
    await admin.press("⬅️ Назад")
    await admin.press("✅ Включить")
    assert "✅ Включено" in admin.text()
    async with sessionmaker() as session:
        (notice,) = (await session.scalars(select(AutoNotice))).all()
        assert notice.delay_minutes == 7 * 24 * 60 and notice.promo_value == 40
        assert notice.audience == "all" and notice.stop_on == ["order"]
        assert notice.promo_prefix == "VIP" and notice.code_line == "⭐ Ваш код: {code}"
        assert notice.line_entities["code_line"][0]["custom_emoji_id"] == "5409"
        assert notice.fast_first == 5


async def test_admin_test_send_text_editor_and_delete(admin: Chatter, sessionmaker) -> None:
    await admin.say("/admin")
    await admin.press("🔔 Уведомления")
    await admin.press("➕ Новое уведомление")
    await admin.press("👁 Прислать себе пример")
    assert "Пример отправлен" in " ".join(admin.alerts())
    assert any("Ваш промокод: NEW" in (c.text or "") for c in _sends(admin.bot, ADMIN_ID))
    async with sessionmaker() as session:
        assert await session.scalar(select(NoticeSend)) is None  # a test leaves no delivery
    await admin.press("💬 Текст, картинка и кнопки")
    assert "⬅️ К уведомлениям" in admin.buttons()
    await admin.press("⬅️ К уведомлениям")
    await admin.press("⏸ Скидка новичкам")
    await admin.press("🎟 Скидка")
    await admin.say("0")
    assert "без промокода" in admin.text() and "⌛ Сгорает" not in " ".join(admin.buttons())
    await admin.press("🗑 Удалить")
    await admin.press("Да, удалить")
    assert "Уведомлений: 0" in admin.text()
    await admin.press("⬅️ В админку")
    await admin.press("🎨 Тексты и кнопки")
    assert not any("Уведомление" in b for b in admin.buttons())
