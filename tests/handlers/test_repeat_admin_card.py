"""«🔁 Повторяющиеся»: the list, the card, its switches, sending now and deleting."""

from collections.abc import AsyncIterator
from typing import Any

import pytest
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.handlers.admin import repeat_card
from shop_bot.handlers.admin.repeat import repeat_section
from shop_bot.repos.uow import Uow
from shop_bot.services.errors import Notice
from shop_bot.services.repeat import runner
from tests.handlers.direct_messaging import Panel, calls, labels, packed, repeat_made


@pytest.fixture
async def panel(uow: Uow, sessionmaker: async_sessionmaker) -> AsyncIterator[Panel]:
    panel = Panel(uow, sessionmaker)
    yield panel
    await panel.close()


def _go(action: str, broadcast_id: int = 0, value: str = "") -> Any:
    return packed("repeat", action, broadcast_id, value)


async def test_the_list_shows_the_state_of_each_and_the_unfinished_ones(panel: Panel) -> None:
    await repeat_made(panel, "Акция")
    await repeat_made(panel, "Черновик", step=2)
    listing = await repeat_section(panel.ctx, _go("list"))
    assert "Рассылок: 2, включено: 0." in listing.text
    assert any(b.startswith("⏸ Акция — ") for b in labels(listing))
    assert "📝 Черновик — не закончена" in labels(listing)
    assert "➕ Новая рассылка" in labels(listing) and "⬅️ К рассылке" in labels(listing)


async def test_opening_a_broadcast_shows_its_card_or_the_step_it_was_left_on(
    panel: Panel,
) -> None:
    done = await repeat_made(panel, "Акция")
    draft = await repeat_made(panel, "Черновик", step=2)
    card = await repeat_section(panel.ctx, _go("item", done.id))
    assert "⏸ На паузе: ничего не отправляется." in card.text
    assert labels(card)[:2] == ["▶️ Включить", "📨 Отправить сейчас"]
    step = await repeat_section(panel.ctx, _go("item", draft.id))
    assert "Шаг 2 из 4 · Когда слать" in step.text
    unknown = await repeat_section(panel.ctx, _go("no_such_action", done.id))
    assert unknown.text == card.text


async def test_a_broadcast_that_is_gone_says_so(panel: Panel) -> None:
    with pytest.raises(Notice, match="Рассылка не найдена: возможно, её уже удалили."):
        await repeat_section(panel.ctx, _go("item", 404))


async def test_a_message_of_another_broadcast_is_not_found(panel: Panel) -> None:
    one = await repeat_made(panel, "Первая")
    other = await repeat_made(panel, "Чужая")
    foreign = (await panel.ctx.uow.repeat.messages(other.id))[0]
    for value in (str(foreign.id), "x", "9999"):
        with pytest.raises(Notice, match="Сообщение не найдено."):
            await repeat_section(panel.ctx, _go("msg", one.id, value))


async def test_the_statistics_screen_has_the_counters_and_a_way_back(panel: Panel) -> None:
    broadcast = await repeat_made(panel, "Акция")
    stats = await repeat_section(panel.ctx, _go("stats", broadcast.id))
    assert "📊 Статистика · «Акция»" in stats.text
    assert "Заблокировавшие бота пропускаются" in stats.text
    assert _go("item", broadcast.id).pack() in calls(stats)


async def test_pause_and_resume_say_what_happens(panel: Panel) -> None:
    broadcast = await repeat_made(panel, "Акция")
    on = await repeat_section(panel.ctx, _go("toggle", broadcast.id))
    assert on.toast == "Включена: первое сообщение уходит сейчас" and broadcast.enabled
    assert "▶️ Включена: бот шлёт её сам." in on.text and "⏸ Пауза" in labels(on)
    off = await repeat_section(panel.ctx, _go("toggle", broadcast.id))
    assert off.toast == "Рассылка на паузе" and not broadcast.enabled
    broadcast.mode = "daily"
    daily = await repeat_section(panel.ctx, _go("toggle", broadcast.id))
    assert daily.toast == "Включена"


async def test_send_now_asks_first_and_then_starts_without_moving_the_schedule(
    panel: Panel, monkeypatch: pytest.MonkeyPatch
) -> None:
    sent: list[int] = []

    async def fake(_uow: Uow, _bot: object, _maker: object, broadcast: Any, _url: str) -> None:
        sent.append(broadcast.id)

    monkeypatch.setattr(runner, "send_now", fake)
    broadcast = await repeat_made(panel, "Акция")
    ask = await repeat_section(panel.ctx, _go("now", broadcast.id))
    assert "Отправить сообщение прямо сейчас всем (0)?" in ask.text
    assert "Расписание не изменится" in ask.text and labels(ask)[:2] == ["Да, отправить", "Нет"]
    assert sent == []
    done = await repeat_section(panel.ctx, _go("nowok", broadcast.id))
    assert done.toast == "Отправка началась. Расписание не изменилось" and sent == [broadcast.id]


async def test_deleting_asks_first_and_waits_for_a_running_send(
    panel: Panel, monkeypatch: pytest.MonkeyPatch
) -> None:
    broadcast = await repeat_made(panel, "Акция")
    ask = await repeat_section(panel.ctx, _go("del", broadcast.id))
    assert "Удалить рассылку «Акция»? Её сообщения и расписание пропадут." in ask.text
    assert labels(ask)[:2] == ["Да, удалить", "Нет"]
    monkeypatch.setattr(runner, "busy", lambda _id: True)
    with pytest.raises(Notice, match="Рассылка сейчас отправляется"):
        await repeat_section(panel.ctx, _go("delok", broadcast.id))
    monkeypatch.setattr(runner, "busy", lambda _id: False)
    gone = await repeat_section(panel.ctx, _go("delok", broadcast.id))
    assert "Рассылок: 0, включено: 0." in gone.text
    assert await panel.ctx.uow.repeat.get(broadcast.id) is None
    assert repeat_card.INTRO in gone.text
