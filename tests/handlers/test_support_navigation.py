"""Leaving support through old navigation buttons never captures unrelated shop input."""

import pytest
from sqlalchemy import func, select

from shop_bot.db.models.support import SupportMessage
from shop_bot.handlers.user.support import SupportState
from shop_bot.keyboards.callbacks import SysCb


@pytest.mark.parametrize("destination", ["archive", "videos", "language"])
async def test_old_shop_callback_leaves_support_input(client, sessionmaker, destination):
    await client.say("/start")
    await client.tap("💬 Поддержка")
    await client.press("✍️ Задать вопрос")
    state = client.dp.fsm.get_context(
        bot=client.bot, chat_id=client.user_id, user_id=client.user_id
    )
    assert await state.get_state() == SupportState.message.state
    await client.press_data(SysCb(name=destination).pack())
    assert await state.get_state() != SupportState.message.state
    await client.say("Это не вопрос в поддержку", message_id=901)
    async with sessionmaker() as session:
        assert await session.scalar(select(func.count()).select_from(SupportMessage)) == 0
