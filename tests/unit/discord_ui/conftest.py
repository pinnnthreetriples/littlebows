from collections.abc import Iterator

import pytest

from shop_bot.services import discord_video


@pytest.fixture(autouse=True)
def no_sender() -> Iterator[None]:
    yield
    discord_video.set_sender(None)
