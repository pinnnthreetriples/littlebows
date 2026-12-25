"""The background part of repeating broadcasts: starts the sends that are due and does them.

The tick (services/jobs.py) calls `start_due` every 30 seconds. A due slot is claimed first: its
next send time is moved forward and committed, and only then are the messages sent, in a task of
its own so that a long run never holds up the other jobs. So a restart neither repeats a send nor
forgets the schedule; after downtime a missed send is made once (the next time is counted from
now, nothing is made up). A run that is still going when the next one is due is skipped."""

import asyncio
import logging
from collections.abc import Callable, Coroutine
from typing import Any

from aiogram import Bot
from aiogram.exceptions import TelegramAPIError, TelegramForbiddenError
from aiogram.types import InlineKeyboardMarkup
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.repeat import RepeatBroadcast, RepeatMessage, RepeatSlot
from shop_bot.repos.uow import Uow
from shop_bot.services import broadcast as pacing
from shop_bot.services import link_buttons
from shop_bot.services.errors import Notice
from shop_bot.services.games import new_game
from shop_bot.services.lifetime import utc_now
from shop_bot.services.live_screen import SLOTS
from shop_bot.services.notify import to_admins
from shop_bot.services.passing import is_passing
from shop_bot.services.repeat import content as texts
from shop_bot.services.repeat import manage, schedule

logger = logging.getLogger(__name__)
CHUNK = 100  # people between two saves of who has got what
EVERYONE = 0  # the slot id of a «send now», which belongs to no slot
RUNNING: set[tuple[int, int]] = set()  # (broadcast id, slot id) of the runs in progress
_tasks: set[asyncio.Task] = set()


def spawn(key: tuple[int, int], job: Coroutine[Any, Any, Any]) -> None:
    """Runs `job` in the background as the run `key`; a failure is logged, never raised."""
    RUNNING.add(key)

    async def guarded() -> None:
        try:
            await job
        except Exception as error:
            logger.exception("Repeating broadcast %s failed: %s", key, error)
        finally:
            RUNNING.discard(key)

    task = asyncio.create_task(guarded())
    _tasks.add(task)
    task.add_done_callback(_tasks.discard)


async def drain() -> None:
    """Waits for the runs in progress: tests, and a quiet shutdown."""
    while _tasks:
        await asyncio.wait(_tasks)  # gather would spin: it does not yield for ended tasks


def busy(broadcast_id: int) -> bool:
    return any(key[0] == broadcast_id for key in RUNNING)


async def start_due(uow: Uow, bot: Bot, maker: async_sessionmaker, config: Settings) -> int:
    """Starts the runs that are due now; returns how many started."""
    now = utc_now()
    for title in await manage.expire(uow, now, config.tz):
        try:
            await to_admins(
                uow, bot, config, f"🔁 Рассылка «{title}» дошла до даты окончания и выключилась."
            )
        except Exception:  # one lost message stops neither the others nor the sends below
            logger.exception("The admins were not told that a repeating broadcast is over")
            await uow.rollback()
    started = 0
    # Ids, not rows: a rollback expires every loaded row.
    for slot_id in [slot.id for slot in await uow.repeat.due_slots(now)]:
        try:
            slot = await uow.repeat.slot(slot_id)
            if slot is None or slot.next_run_at is None or slot.next_run_at > now:
                continue  # read again, and somebody has sent or stopped it meanwhile
            broadcast = await uow.repeat.get(slot.broadcast_id)
            if broadcast is not None and await _claim(uow, bot, maker, config, broadcast, slot):
                started += 1
        except Exception:  # one broken broadcast never stops the others
            logger.exception("Repeating broadcast slot %s failed", slot_id)
            await uow.rollback()
    return started


async def _claim(
    uow: Uow,
    bot: Bot,
    maker: async_sessionmaker,
    config: Settings,
    broadcast: RepeatBroadcast,
    slot: RepeatSlot,
) -> bool:
    key = (broadcast.id, slot.id)
    now = utc_now()
    ahead = schedule.following(broadcast, slot.lang, slot.next_run_at or now, now, config.tz)
    has_messages = bool(await uow.repeat.messages(broadcast.id))
    skip = key in RUNNING or not has_messages
    index = slot.cursor
    taken = await uow.repeat.claim(slot, ahead, advance=not skip)
    await uow.commit()
    if skip or not taken:
        if taken:
            logger.info("Repeating broadcast %s skipped a send: %s", key, "busy or empty")
        return False
    spawn(key, run(maker, bot, broadcast.id, slot.lang, index, config.webapp_url))
    return True


async def send_now(
    uow: Uow,
    bot: Bot,
    maker: async_sessionmaker,
    broadcast: RepeatBroadcast,
    webapp_url: str = "",
) -> None:
    """A send to everyone right now, in its turn of the messages; the schedule does not move."""
    if busy(broadcast.id):
        raise Notice("Эта рассылка сейчас отправляется. Подождите, пока закончится.")
    if not await uow.repeat.messages(broadcast.id):
        raise Notice("В рассылке нет сообщений.")
    slots = await uow.repeat.slots(broadcast.id)
    index = min((s.cursor for s in slots), default=0)
    for slot in slots:
        slot.cursor = index + 1  # the scheduled send goes on with the next message
    key = (broadcast.id, EVERYONE)
    uow.after_commit(lambda: spawn(key, run(maker, bot, broadcast.id, None, index, webapp_url)))


def kick(maker: async_sessionmaker, bot: Bot, config: Settings) -> None:
    """Looks for due sends now instead of at the next tick: a broadcast just switched on sends
    its first message at once."""

    async def look() -> None:
        async with maker() as session:
            await start_due(Uow(session), bot, maker, config)

    task = asyncio.create_task(look())
    _tasks.add(task)
    task.add_done_callback(_tasks.discard)


async def run(
    maker: async_sessionmaker,
    bot: Bot,
    broadcast_id: int,
    group: str | None,
    index: int,
    webapp_url: str = "",
) -> pacing.Report:
    """One send of a broadcast: the message number `index` to the people of `group` (None: all).
    `webapp_url` is the Mini App's address: «🎮 Играть» opens `new_game.games_url` of it."""
    async with maker() as session:
        uow = Uow(session)
        broadcast = await uow.repeat.get(broadcast_id)
        messages = await uow.repeat.messages(broadcast_id)
        if broadcast is None or not messages:
            return pacing.Report()
        message = messages[index % len(messages)]
        people = [
            (user_id, lang)
            for user_id, lang in await uow.users.audience_langs()
            if group is None or schedule.group_of(broadcast, lang) == group
        ]
        report = await _send_all(uow, bot, broadcast, message, people, webapp_url)
        await uow.repeat.add_report(
            broadcast_id, report.delivered, len(report.blocked), report.failed, utc_now()
        )
        await uow.commit()
        return report


async def _send_all(
    uow: Uow,
    bot: Bot,
    broadcast: RepeatBroadcast,
    message: RepeatMessage,
    people: list[tuple[int, str | None]],
    webapp_url: str,
) -> pacing.Report:
    report = pacing.Report()
    last = await uow.repeat.last_messages(broadcast.id) if broadcast.delete_previous else {}
    # «Играть» opens the game in Telegram while it is open to the players (new_game.games_url)
    keyboard = link_buttons.per_language(message.buttons, await new_game.games_url(uow, webapp_url))
    await uow.commit()  # no connection is held while Telegram answers
    for start in range(0, len(people), CHUNK):
        sent: dict[int, int] = {}
        blocked_before = len(report.blocked)
        for user_id, lang in people[start : start + CHUNK]:
            new_id = await _one(bot, user_id, message, lang, keyboard, last.get(user_id), report)
            if new_id is not None:
                sent[user_id] = new_id
        await uow.repeat.remember(broadcast.id, sent, utc_now())
        await uow.users.mark_blocked(report.blocked[blocked_before:])
        await uow.commit()
    return report


async def _one(
    bot: Bot,
    user_id: int,
    message: RepeatMessage,
    lang: str | None,
    keyboard: Callable[[str | None], InlineKeyboardMarkup | None],
    old: int | None,
    report: pacing.Report,
) -> int | None:
    """One person: the new message, then the previous one is deleted. The id of the new message,
    or None when it did not arrive; what happened is counted in `report`, nothing is raised. A
    message that arrived before something broke is remembered, though its person counts as failed."""
    new_id: int | None = None
    try:
        content, reply = texts.content_for(message, lang), keyboard(lang)
        sent = await pacing.flood_safe(lambda: texts.send(bot, user_id, content, reply))
        new_id = sent.message_id
        if link_buttons.has_callback(reply):
            # A press under it opens a screen as a new message: this one stays until the next send.
            await SLOTS.pin(user_id, new_id)
        if old is not None:
            await asyncio.sleep(pacing.SEND_DELAY)
            await _delete(bot, user_id, old)
            await SLOTS.pin(user_id, old, on=False)
        report.delivered += 1
    except TelegramForbiddenError:
        report.blocked.append(user_id)
    except TelegramAPIError as error:
        logger.warning("Repeating broadcast to %s failed: %s", user_id, error)
        report.failed += 1
    except Exception:  # one broken person never stops the others
        logger.exception("Repeating broadcast to %s failed", user_id)
        report.failed += 1
    await asyncio.sleep(pacing.SEND_DELAY)
    return new_id


async def _delete(bot: Bot, user_id: int, message_id: int) -> None:
    """The previous message; one gone already, or older than 48 hours, stays. Nobody comes back
    for it later, so a passing failure is tried once more here."""
    for _attempt in range(2):
        try:
            await pacing.flood_safe(lambda: bot.delete_message(user_id, message_id))
            return
        except TelegramAPIError as error:
            if not is_passing(error):
                return
        await asyncio.sleep(pacing.SEND_DELAY)


async def preview(
    bot: Bot,
    chat_id: int,
    messages: list[RepeatMessage],
    lang: str | None,
    webapp_url: str = "",
) -> int:
    """Sends the admin every message of the broadcast as it looks to a person; returns how many.
    Its buttons that open the bot's screens do nothing: the admin stays where they are."""
    count = 0
    for message in messages:
        keyboard = link_buttons.markup(message.buttons, webapp_url, lang, preview=True)
        try:
            await texts.send(bot, chat_id, texts.content_for(message, lang), keyboard)
        except TelegramAPIError as error:
            raise Notice(f"Не удалось отправить пример: {error.message}") from error
        count += 1
    return count
