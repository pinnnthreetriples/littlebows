"""«🔔 Автоуведомления»: the questions on the card, the values typed in answer, the refusals."""

from collections.abc import AsyncIterator

import pytest
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.notices import AutoNotice
from shop_bot.handlers.admin.notices import notices_section, on_notice_field
from shop_bot.repos.uow import Uow
from shop_bot.services.errors import Notice
from tests.handlers.direct_messaging import Panel, labels, packed


@pytest.fixture
async def panel(uow: Uow, sessionmaker: async_sessionmaker) -> AsyncIterator[Panel]:
    panel = Panel(uow, sessionmaker)
    yield panel
    await panel.close()


async def _new(panel: Panel) -> AutoNotice:
    await notices_section(panel.ctx, packed("notices", "new"))
    return (await panel.ctx.uow.notices.all())[-1]


async def _type(panel: Panel, notice: AutoNotice, field: str, text: str) -> None:
    ask = await notices_section(panel.ctx, packed("notices", "field", notice.id, field))
    assert "Сейчас:" in ask.text and labels(ask)[0] == "Отмена"
    await on_notice_field(panel.message(text), panel.ctx, await panel.input_payload())


async def test_an_unknown_field_is_refused(panel: Panel) -> None:
    notice = await _new(panel)
    with pytest.raises(Notice, match="Поле не найдено."):
        await notices_section(panel.ctx, packed("notices", "field", notice.id, "nope"))


async def test_the_question_shows_the_delay_as_a_person_reads_it(panel: Panel) -> None:
    notice = await _new(panel)
    ask = await notices_section(panel.ctx, packed("notices", "field", notice.id, "delay"))
    assert "Сейчас: 30 мин" in ask.text and "Например: 30м" in ask.text


@pytest.mark.parametrize(
    ("field", "wrong", "hint"),
    [
        ("title", "   ", "Название — от 1 до 64 символов."),
        ("title", "я" * 65, "Название — от 1 до 64 символов."),
        ("promo_value", "500", "Скидка — от 1 до 100 процентов"),
        ("promo_hours", "0ч", "Срок — от 1 до"),
        ("prefix", "не латиница", "Только латинские буквы"),
        ("fast_first", "99", "От 0 до"),
        ("fast_last", "-5", "От 0 до"),
        ("code_line", "без кода", "В строке должно быть {code}."),
        ("timer_line", "без времени", "В строке должно быть {time}."),
        ("expired_line", "   ", "Строка — от 1 до"),
    ],
)
async def test_a_wrong_value_is_refused_and_nothing_changes(
    panel: Panel, field: str, wrong: str, hint: str
) -> None:
    notice = await _new(panel)
    before = notice.title, notice.promo_value, notice.promo_hours, notice.code_line
    with pytest.raises(Notice, match=hint.replace("{", r"\{").replace("}", r"\}")):
        await _type(panel, notice, field, wrong)
    assert (notice.title, notice.promo_value, notice.promo_hours, notice.code_line) == before


async def test_typed_values_are_saved_and_the_card_shows_them(panel: Panel) -> None:
    notice = await _new(panel)
    await _type(panel, notice, "title", "  Скидка новичкам ")
    await _type(panel, notice, "delay", "2ч")
    await _type(panel, notice, "promo_value", "20%")
    await _type(panel, notice, "promo_hours", "12 ч")
    await _type(panel, notice, "prefix", "vip")
    await _type(panel, notice, "fast_first", "5м")
    await _type(panel, notice, "fast_last", "0")
    assert (notice.title, notice.delay_minutes, notice.promo_value) == ("Скидка новичкам", 120, 20)
    assert (notice.promo_hours, notice.promo_prefix) == (12, "VIP")
    assert (notice.fast_first, notice.fast_last) == (5, 0)
    card = panel.bot.session.calls[-1]
    assert "Скидка новичкам" in str(getattr(card, "text", ""))
    await _type(panel, notice, "prefix", "-")
    assert notice.promo_prefix == ""


async def test_a_line_keeps_what_was_typed_and_returns_to_the_lines(panel: Panel) -> None:
    notice = await _new(panel)
    lines = await notices_section(panel.ctx, packed("notices", "lines", notice.id))
    assert "✏️ Строка с кодом" in labels(lines) and "⬅️ Назад" in labels(lines)
    assert "{code}" in lines.text and "{time}" in lines.text
    await _type(panel, notice, "code_line", "Ваш код: {code}")
    assert notice.code_line == "Ваш код: {code}"
    shown = str(getattr(panel.bot.session.calls[-1], "text", ""))
    assert "Строки под текстом уведомления" in shown and "Ваш код: {code}" in shown
