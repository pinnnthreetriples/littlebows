"""Sending the admin's one-off broadcast: the admin's message is copied to every person.

How far it has got is in the database (db/models/one_off.py): `resume` continues it after a
restart."""

import asyncio
import logging
from collections.abc import Coroutine
from contextlib import suppress
from typing import Any

from aiogram import Bot
from aiogram.exceptions import TelegramAPIError

from shop_bot.config import Settings
from shop_bot.handlers.admin.common import adm, panel
from shop_bot.handlers.ui import put_screen
from shop_bot.keyboards.builder import cb
from shop_bot.repos.uow import Uow
from shop_bot.services import link_buttons, one_off
from shop_bot.services.broadcast import Report, message_for, report_text, send_all
from shop_bot.services.games import new_game

logger = logging.getLogger(__name__)
RESUMED = (
    "▶️ Бот перезапустился, рассылка продолжается. Осталось написать: {left}. "
    "Пришлю отчёт, когда закончу."
)
_tasks: set[asyncio.Task] = set()


async def forget(bot: Bot, draft: dict[str, Any]) -> None:
    """The draft is the admin's own messages: they go once the broadcast is sent or cancelled."""
    for message_id in [draft["message_id"], *draft["variants"].values()]:
        with suppress(TelegramAPIError):
            await bot.delete_message(draft["chat_id"], message_id)


def spawn(work: Coroutine[Any, Any, None]) -> None:
    task = asyncio.create_task(work)
    _tasks.add(task)
    task.add_done_callback(_tasks.discard)


async def stop() -> None:
    """At shutdown: the broadcasts stop between two people and continue after the start."""
    tasks = list(_tasks)
    for task in tasks:
        task.cancel()
    await asyncio.gather(*tasks, return_exceptions=True)


async def resume(bot: Bot, maker: Any, config: Settings) -> None:
    """At start: the broadcasts a restart cut go on."""
    for broadcast_id in await one_off.to_continue(maker):
        spawn(run(bot, maker, config, broadcast_id, resumed=True))


async def _tell(bot: Bot, chat_id: int, text: str) -> None:
    """A word to the admin; one that does not arrive never stops the broadcast."""
    try:
        await put_screen(bot, chat_id, panel(text, [[cb("⬅️ К рассылке", adm("broadcast"))]]))
    except TelegramAPIError as error:
        logger.warning("The admin %s was not told about the broadcast: %s", chat_id, error)


async def run(
    bot: Bot, maker: Any, config: Settings, broadcast_id: int, resumed: bool = False
) -> None:
    """Sends the broadcast to everyone whose turn has not come, then reports to the admin."""
    async with maker() as session:
        uow = Uow(session)
        row = await uow.one_off.get(broadcast_id)
        if row is None:
            return
        people = await uow.one_off.people(row)
        # The labels of ready buttons come in each person's language; «Играть» opens the game
        # while it is open to the players (new_game.games_url).
        games = await new_game.games_url(uow, config.webapp_url)
    draft, cursor, last = row.draft, row.cursor, Report()
    keyboard = link_buttons.per_language(draft.get("buttons", []), games)
    if resumed and people:
        await _tell(bot, row.chat_id, RESUMED.format(left=len(people)))
    for cursor, lang in people:
        await one_off.step(maker, broadcast_id, cursor, last)
        target = (cursor, message_for(lang, draft["message_id"], draft["variants"]))
        last = await send_all(bot, [target], draft["chat_id"], keyboard(lang))
    await one_off.step(maker, broadcast_id, cursor, last)
    await _finish(bot, maker, broadcast_id)


async def _finish(bot: Bot, maker: Any, broadcast_id: int) -> None:
    async with maker() as session:
        uow = Uow(session)
        row = await uow.one_off.get(broadcast_id)
        if row is None:
            return
        await _tell(bot, row.chat_id, report_text(row.delivered, row.blocked, row.failed))
        await forget(bot, row.draft)
        await uow.one_off.finish(broadcast_id)
        await uow.commit()
