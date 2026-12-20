"""«🔁 Повторяющиеся»: the four steps of making one, going back, leaving and finishing."""

from collections.abc import AsyncIterator

import pytest
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.handlers.admin.repeat import repeat_section
from shop_bot.handlers.admin.repeat_inputs import on_message
from shop_bot.repos.uow import Uow
from shop_bot.services.errors import Notice
from tests.handlers.direct_messaging import Panel, labels, packed, repeat_made


@pytest.fixture
async def panel(uow: Uow, sessionmaker: async_sessionmaker) -> AsyncIterator[Panel]:
    panel = Panel(uow, sessionmaker)
    yield panel
    await panel.close()


async def _go(panel: Panel, action: str, broadcast_id: int = 0, value: str = ""):
    return await repeat_section(panel.ctx, packed("repeat", action, broadcast_id, value))


async def test_a_new_broadcast_asks_for_its_first_message_and_stops_at_step_one(
    panel: Panel,
) -> None:
    ask = await _go(panel, "new")
    assert ask.text.startswith("Шаг 1 из 4 · Сообщение") and labels(ask)[0] == "Отмена"
    await on_message(panel.message("Акция недели"), panel.ctx, await panel.input_payload())
    (broadcast,) = await panel.ctx.uow.repeat.all()
    assert broadcast.step == 1 and broadcast.title == "Акция недели" and not broadcast.enabled


async def test_next_and_back_walk_the_steps_and_stop_at_both_ends(panel: Panel) -> None:
    draft = await repeat_made(panel, "Акция", step=1)
    back = await _go(panel, "prev", draft.id)
    assert draft.step == 1 and back.text.startswith("Шаг 1 из 4 · Сообщение")
    titles = ["Когда слать", "Дополнительно", "Проверка", "Проверка"]
    for step, title in zip((2, 3, 4, 4), titles, strict=True):
        screen = await _go(panel, "next", draft.id)
        assert draft.step == step and screen.text.startswith(f"Шаг {step} из 4 · {title}")
    assert labels(screen)[:3] == [
        "👁 Прислать себе пример",
        "▶️ Включить",
        "💾 Оставить выключенной",
    ]
    prev = await _go(panel, "prev", draft.id)
    assert draft.step == 3 and prev.text.startswith("Шаг 3 из 4")


async def test_the_check_step_sends_an_example_and_keeps_the_screen_below_it(
    panel: Panel,
) -> None:
    draft = await repeat_made(panel, "Акция", step=4)
    screen = await _go(panel, "rtest", draft.id)
    assert screen.toast == "Пример отправлен вам отдельным сообщением (1 шт.)" and screen.fresh
    assert "Шаг 4 из 4 · Проверка" in screen.text


async def test_cancelling_throws_the_draft_away(panel: Panel) -> None:
    draft = await repeat_made(panel, "Акция", step=3)
    listing = await _go(panel, "cancel", draft.id)
    assert listing.toast == "Рассылка не сохранена" and "Рассылок: 0" in listing.text
    assert await panel.ctx.uow.repeat.get(draft.id) is None


async def test_saving_leaves_it_switched_off_and_turning_on_starts_it(panel: Panel) -> None:
    saved = await repeat_made(panel, "Первая", step=4)
    card = await _go(panel, "save", saved.id)
    assert card.toast == "Сохранено, рассылка выключена" and saved.step == 0
    assert "⏸ На паузе" in card.text and not saved.enabled
    started = await repeat_made(panel, "Вторая", step=4)
    card = await _go(panel, "on", started.id)
    assert started.enabled and started.step == 0
    assert "▶️ Включена: бот шлёт её сам." in card.text and card.toast


@pytest.mark.parametrize("action", ["next", "prev", "cancel", "on", "save"])
async def test_a_finished_broadcast_cannot_be_walked_through_again(
    panel: Panel, action: str
) -> None:
    done = await repeat_made(panel, "Готовая")
    with pytest.raises(Notice, match="Эта рассылка уже настроена."):
        await _go(panel, action, done.id)
    assert await panel.ctx.uow.repeat.get(done.id) is done
