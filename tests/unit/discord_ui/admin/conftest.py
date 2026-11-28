from collections.abc import Iterator

import pytest

from shop_bot.discord_ui.admin import runtime
from shop_bot.services import commands


@pytest.fixture(autouse=True)
def telegram_name(monkeypatch: pytest.MonkeyPatch) -> Iterator[None]:
    """The statistics print the bot's @name: it is known, nobody calls Telegram."""
    monkeypatch.setitem(commands._bot_username, "name", "shop_test_bot")  # noqa: SLF001
    runtime.install(None, None)
    runtime.STORAGE.storage.clear()  # the drafts of one test are not the next one's
    yield
    runtime.install(None, None)
