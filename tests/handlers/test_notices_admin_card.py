"""«🔔 Автоуведомления»: the list, the card, its switches, the example and the delete question."""

from collections.abc import AsyncIterator

import pytest
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.notices import AutoNotice, NoticeSend
from shop_bot.db.models.shop import PromoCode, User
from shop_bot.handlers.admin import notices
from shop_bot.handlers.admin.notices import notices_section
from shop_bot.repos.uow import Uow
from shop_bot.services.errors import Notice
from shop_bot.services.lifetime import utc_now
from shop_bot.services.newbie_pings import KINDS
from tests.handlers.direct_messaging import Panel, calls, labels, packed
from tests.handlers.harness import USER_ID


@pytest.fixture
async def panel(uow: Uow, sessionmaker: async_sessionmaker) -> AsyncIterator[Panel]:
    panel = Panel(uow, sessionmaker)
    yield panel
    await panel.close()


async def _new(panel: Panel, **fields: object) -> AutoNotice:
    await notices_section(panel.ctx, packed("notices", "new"))
    notice = (await panel.ctx.uow.notices.all())[-1]
    for name, value in fields.items():
        setattr(notice, name, value)
    return notice


async def test_the_list_marks_every_notice_on_or_off_and_has_the_way_back(panel: Panel) -> None:
    await _new(panel, title="Скидка новичкам", enabled=True)
    await _new(panel, title="Напоминание")
    screen = await notices_section(panel.ctx, packed("notices"))
    assert "Уведомлений: 2" in screen.text
    assert "✅ Скидка новичкам" in labels(screen) and "⏸ Напоминание" in labels(screen)
    assert "➕ Новое уведомление" in labels(screen) and "⬅️ К рассылке" in labels(screen)


async def test_a_notice_that_is_gone_says_so(panel: Panel) -> None:
    with pytest.raises(Notice, match="Уведомление не найдено."):
        await notices_section(panel.ctx, packed("notices", "item", 999))


async def test_the_card_counts_what_was_sent_and_the_codes_used(panel: Panel) -> None:
    notice = await _new(panel, enabled=True)
    session, now = panel.ctx.uow.session, utc_now()
    session.add_all([User(id=USER_ID + n, first_name="Тест") for n in range(3)])
    code = PromoCode(code="NEWUSED", percent=50, uses=1)
    session.add(code)
    await session.flush()
    for n, status in enumerate(("live", "done", "failed")):
        promo_id = code.id if status == "done" else None
        send = NoticeSend(notice_id=notice.id, user_id=USER_ID + n, status=status, sent_at=now)
        send.promo_id = promo_id
        session.add(send)
    await session.flush()
    card = await notices_section(panel.ctx, packed("notices", "item", notice.id))
    assert "📊 Отправлено: 2 · таймер идёт: 1 · воспользовались промокодом: 1" in card.text
    assert "не доставлено: 1" in card.text
    assert "✅ Включено — бот рассылает его сам." in card.text


async def test_the_card_buttons_follow_the_discount_and_the_timer(panel: Panel) -> None:
    notice = await _new(panel, promo_value=0)
    card = await notices_section(panel.ctx, packed("notices", "item", notice.id))
    assert "🎟 Скидка: без промокода" in labels(card)
    assert not any(b.startswith("⌛") for b in labels(card))
    assert "Промокод: нет" in card.text
    notice.promo_value = 25
    card = await notices_section(panel.ctx, packed("notices", "item", notice.id))
    assert "🎟 Скидка: 25%" in labels(card) and "⏳ Таймер: вкл" in labels(card)
    assert "📝 Строки про промокод" in labels(card) and "⚡ Сек. в начале: 10 мин" in labels(card)
    assert "секунды идут первые 10 мин" in card.text
    off = await notices_section(panel.ctx, packed("notices", "timer", notice.id))
    assert off.toast == "Таймер выключен" and "⏳ Таймер: выкл" in labels(off)
    assert not any(b.startswith("⚡") for b in labels(off))
    assert "⏳ Таймер не показывается." in off.text
    on = await notices_section(panel.ctx, packed("notices", "timer", notice.id))
    assert on.toast == "Таймер включён"


async def test_the_card_has_a_text_editor_button_for_its_screen(panel: Panel) -> None:
    notice = await _new(panel)
    card = await notices_section(panel.ctx, packed("notices", "item", notice.id))
    screen = await panel.ctx.uow.screens.get(notice.screen_key)
    assert screen is not None and "💬 Текст, картинка и кнопки" in labels(card)
    assert any(c.startswith("e:") and str(screen.id) in c for c in calls(card))
    assert "👁 Прислать себе пример" in labels(card) and "🗑 Удалить" in labels(card)


async def test_switching_on_off_the_audience_and_the_stop_condition_give_a_toast(
    panel: Panel,
) -> None:
    notice = await _new(panel)
    on = await notices_section(panel.ctx, packed("notices", "toggle", notice.id))
    assert on.toast == "Включено" and notice.enabled and "✅ Выключить" not in labels(on)
    off = await notices_section(panel.ctx, packed("notices", "toggle", notice.id))
    assert off.toast == "Выключено" and not notice.enabled and "⏸ Выключено." in off.text
    everyone = await notices_section(panel.ctx, packed("notices", "audience", notice.id))
    assert everyone.toast == "Всем, и тем, кто уже в базе" and "👥 Кому: всем" in labels(everyone)
    newbies = await notices_section(panel.ctx, packed("notices", "audience", notice.id))
    assert newbies.toast == "Только новым" and notice.audience == "new"
    stop = await notices_section(panel.ctx, packed("notices", "stop", notice.id, "order"))
    assert stop.toast == "Условие изменено" and "▫️ покупка" in labels(stop)


async def test_a_ping_is_switched_from_the_list(panel: Panel) -> None:
    kind = KINDS[1]
    first = await notices_section(panel.ctx, packed("notices", "ping", value=kind.key))
    second = await notices_section(panel.ctx, packed("notices", "ping", value=kind.key))
    assert {first.toast, second.toast} == {"Включено", "Выключено"}
    assert any(kind.title in b for b in labels(second))
    nothing = await notices_section(panel.ctx, packed("notices", "ping", value="no_such_kind"))
    assert nothing.toast == "Нет такого сообщения"


async def test_the_example_is_sent_and_the_card_goes_below_it(panel: Panel) -> None:
    notice = await _new(panel)
    screen = await notices_section(panel.ctx, packed("notices", "test", notice.id))
    assert screen.toast == "Пример отправлен вам отдельным сообщением" and screen.fresh
    assert screen.text.startswith("🔔 «")


async def test_an_example_that_cannot_be_sent_says_so(
    panel: Panel, monkeypatch: pytest.MonkeyPatch
) -> None:
    async def refuse(*_args: object, **_kwargs: object) -> bool:
        return False

    monkeypatch.setattr(notices, "deliver", refuse)
    notice = await _new(panel)
    with pytest.raises(Notice, match="Не удалось отправить пример."):
        await notices_section(panel.ctx, packed("notices", "test", notice.id))


async def test_deleting_asks_first_and_then_returns_to_the_list(panel: Panel) -> None:
    notice = await _new(panel, title="Лишнее")
    ask = await notices_section(panel.ctx, packed("notices", "del", notice.id))
    assert "Удалить уведомление «Лишнее»?" in ask.text
    assert labels(ask)[:2] == ["Да, удалить", "Нет"]
    gone = await notices_section(panel.ctx, packed("notices", "delok", notice.id))
    assert "Уведомлений: 0" in gone.text and await panel.ctx.uow.notices.get(notice.id) is None
