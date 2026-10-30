from types import SimpleNamespace
from typing import Any
from unittest.mock import AsyncMock, MagicMock

from aiogram.exceptions import TelegramAPIError

from shop_bot.config import Settings

CHAT_ID = -100123
USER = 1001


def perms(admin: bool = True, post: bool = True, delete: bool = True) -> Any:
    return SimpleNamespace(is_admin=admin, post_messages=post, delete_messages=delete)


def bot_member(status: str = "administrator", post: bool = True, delete: bool = True) -> Any:
    return SimpleNamespace(status=status, can_post_messages=post, can_delete_messages=delete)


class FakeBot:
    """aiogram Bot stand-in: who is what in the target channel is a dict."""

    def __init__(self, members: dict[int, Any] | None = None) -> None:
        self.members = members if members is not None else {}
        self.sent: list[tuple[int, str]] = []
        self.get_chat = AsyncMock(return_value=SimpleNamespace(id=CHAT_ID))

    async def me(self) -> Any:
        return SimpleNamespace(id=7, username="shop_bot")

    async def get_chat_member(self, chat_id: int, user_id: int) -> Any:
        assert chat_id == CHAT_ID
        if user_id not in self.members:
            raise TelegramAPIError(method=MagicMock(), message="chat not found")
        return self.members[user_id]

    async def send_message(self, user_id: int, text: str, **_: Any) -> None:
        self.sent.append((user_id, text))


class FakeReader:
    def __init__(self, user_perms: Any = None) -> None:
        self.user_perms = user_perms
        self.get_permissions = AsyncMock(side_effect=self._perms)

    async def _perms(self, *_: Any) -> Any:
        if self.user_perms is None:
            raise ValueError("not a participant")
        return self.user_perms

    async def get_entity(self, ref: Any) -> Any:
        return SimpleNamespace(id=123)

    async def get_dialogs(self, **_: Any) -> list[Any]:
        return []


class FakePool:
    def __init__(self, reader: FakeReader) -> None:
        self._reader = reader
        self.bot_client = SimpleNamespace(name="bot-client")

    async def reader(self, _config: Settings) -> FakeReader:
        return self._reader

    async def bot_writer(self, _config: Settings) -> Any:
        return self.bot_client

    async def account_username(self, _config: Settings) -> str:
        return "copier_acc"

    async def close(self) -> None:
        return None
