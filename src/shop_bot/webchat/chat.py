"""One web chat's messages: kept in the store, announced to the page through the hub."""

from collections.abc import Callable
from typing import Any

from shop_bot.webchat import files
from shop_bot.webchat.hub import Hub
from shop_bot.webchat.store import ChatStore

FILE_PATH = "/w/file/"
Body = dict[str, Any]


class WebChat:
    def __init__(self, store: ChatStore, hub: Hub, bot_token: str) -> None:
        self.store, self.hub, self.token = store, hub, bot_token

    def for_page(self, body: Body) -> Body:
        """The body with a signed address for its file; the store keeps only the ref."""
        media = body.get("media")
        if not media:
            return body
        token = files.token_for(self.token, media["ref"], media["kind"])
        shown = {k: v for k, v in media.items() if k != "ref"} | {"url": FILE_PATH + token}
        return body | {"media": shown}

    async def send(self, user_id: int, body: Body) -> int:
        message_id = await self.store.add(user_id, body)
        await self.hub.emit(user_id, {"op": "msg", "id": message_id, "body": self.for_page(body)})
        return message_id

    async def edit(
        self, user_id: int, message_id: int, change: Callable[[Body], Body | None]
    ) -> Body | None:
        """Applies `change` to the message; None when there is no such message or `change`
        refuses it (returns None)."""
        body = await self.store.get(user_id, message_id)
        if body is None:
            return None
        changed = change(body)
        if changed is None:
            return None
        changed["edited"] = True
        await self.store.put(user_id, message_id, changed)
        op = {"op": "msg", "id": message_id, "body": self.for_page(changed)}
        await self.hub.emit(user_id, op)
        return changed

    async def delete(self, user_id: int, message_id: int) -> bool:
        if not await self.store.remove(user_id, message_id):
            return False
        await self.hub.emit(user_id, {"op": "del", "id": message_id})
        return True

    async def toast(self, user_id: int, text: str, alert: bool) -> None:
        await self.hub.emit(user_id, {"op": "toast", "text": text, "alert": alert})

    async def typing(self, user_id: int) -> None:
        await self.hub.emit(user_id, {"op": "typing"})

    async def keyboard(self, user_id: int, rows: list[list[dict[str, str]]] | None) -> None:
        await self.store.set_keyboard(user_id, rows)
        await self.hub.emit(user_id, {"op": "kb", "rows": rows})

    async def history(self, user_id: int) -> list[Body]:
        return [
            {"id": message_id, "body": self.for_page(body)}
            for message_id, body in await self.store.history(user_id)
        ]
