from unittest.mock import AsyncMock

from shop_bot.keyboards.callbacks import SysCb
from shop_bot.services.copier import CopierQueue
from tests.handlers import test_copier
from tests.handlers.harness import Chatter

# Fixtures shared with the wizard tests.
config, queue, access = test_copier.config, test_copier.queue, test_copier.access
walk_to_confirmation = test_copier.walk_to_confirmation


async def test_typed_source_is_deleted_and_step_two_edits_the_screen(
    client: Chatter, queue: CopierQueue, access: AsyncMock
) -> None:
    await client.say("/start")
    await client.press_data(SysCb(name="copier_new").pack())
    step_one = client.last.message_id
    before = len(client.session.calls)
    await client.say("@source_news")

    calls = client.session.calls[before:]
    names = [type(c).__name__ for c in calls]
    assert "SendMessage" not in names
    assert "DeleteMessage" in names
    (edit,) = [c for c in calls if type(c).__name__ == "EditMessageText"]
    assert edit.message_id == step_one
    assert "Шаг 2 из 2" in client.text()


async def test_filter_plan_follows_the_bullet_list(
    client: Chatter, queue: CopierQueue, access: AsyncMock
) -> None:
    await walk_to_confirmation(client)
    await client.press_data("copier_toggle_clear")
    await client.press_data("copier_toggle_clear")
    await client.say("посты 12, 15")
    await client.press_data("copier_filter_confirm")
    text = client.text()
    assert text.index("Количество постов") < text.index("План выборочного удаления")
    assert text.index("План выборочного удаления") < text.index("Старые посты удаляются")
