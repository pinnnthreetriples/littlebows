"""Making, switching and re-planning repeating broadcasts."""

import logging
from datetime import datetime
from zoneinfo import ZoneInfo

from shop_bot.db.models.repeat import RepeatBroadcast, RepeatMessage, RepeatSlot
from shop_bot.repos.uow import Uow
from shop_bot.services.errors import Notice
from shop_bot.services.repeat import content as texts
from shop_bot.services.repeat import schedule

logger = logging.getLogger(__name__)
MAX_MESSAGES = 10
MAX_TITLE = 64


def _title(content: texts.Content) -> str:
    first = (content["text"].strip().splitlines() or [""])[0].strip()
    named = first or {"photo": "Фото", "video": "Видео"}.get(content["kind"], "Рассылка")
    return named[:40]


async def create(uow: Uow, content: texts.Content) -> RepeatBroadcast:
    """A new broadcast, switched off, with its first message; the wizard is at step 1."""
    broadcast = RepeatBroadcast(title=_title(content), step=1, sort=await uow.repeat.next_sort())
    uow.add(broadcast)
    await uow.flush()
    uow.add(RepeatSlot(broadcast_id=broadcast.id, lang="", cursor=0))
    await add_message(uow, broadcast, content)
    return broadcast


async def add_message(
    uow: Uow, broadcast: RepeatBroadcast, content: texts.Content
) -> RepeatMessage:
    existing = await uow.repeat.messages(broadcast.id)
    if len(existing) >= MAX_MESSAGES:
        raise Notice(f"Сообщений в одной рассылке — не больше {MAX_MESSAGES}.")
    message = RepeatMessage(broadcast_id=broadcast.id, pos=len(existing))
    texts.apply(message, content)
    uow.add(message)
    await uow.flush()
    return message


async def remove_message(uow: Uow, broadcast: RepeatBroadcast, message: RepeatMessage) -> None:
    left = [m for m in await uow.repeat.messages(broadcast.id) if m.id != message.id]
    if not left:
        raise Notice("Последнее сообщение убрать нельзя: рассылке нечего отправлять.")
    await uow.delete(message)
    for pos, other in enumerate(left):
        other.pos = pos
    await uow.flush()


async def plan(
    uow: Uow, broadcast: RepeatBroadcast, now: datetime, tz: ZoneInfo, immediate: bool = False
) -> None:
    """Fits the send times to the schedule: one slot per group, the time of each one stored.
    Paused broadcasts keep their slots (and the turn of the message) with nothing planned."""
    slots = {slot.lang: slot for slot in await uow.repeat.slots(broadcast.id)}
    turn = slots[""].cursor if "" in slots else 0
    wanted = schedule.wanted_langs(broadcast)
    for lang, slot in slots.items():
        if lang not in wanted:
            await uow.delete(slot)
    for lang in wanted:
        slot = slots.get(lang) or RepeatSlot(broadcast_id=broadcast.id, lang=lang, cursor=turn)
        slot.next_run_at = (
            schedule.first_run(broadcast, lang, now, tz, immediate) if broadcast.enabled else None
        )
        uow.add(slot)
    await uow.flush()


async def switch_on(uow: Uow, broadcast: RepeatBroadcast, now: datetime, tz: ZoneInfo) -> None:
    if not await uow.repeat.messages(broadcast.id):
        raise Notice("Сначала добавьте сообщение.")
    if schedule.finished(broadcast, now, tz):
        raise Notice("Дата окончания уже прошла: поменяйте её в «⚙️ Дополнительно».")
    broadcast.enabled, broadcast.step = True, 0
    await plan(uow, broadcast, now, tz, immediate=True)


async def switch_off(uow: Uow, broadcast: RepeatBroadcast, now: datetime, tz: ZoneInfo) -> None:
    broadcast.enabled = False
    await plan(uow, broadcast, now, tz)


async def expire(uow: Uow, now: datetime, tz: ZoneInfo) -> list[str]:
    """Switches off the broadcasts whose last day is over; returns their titles."""
    done = []
    # Ids, not rows: a rollback expires every loaded row.
    for broadcast_id in [broadcast.id for broadcast in await uow.repeat.enabled()]:
        try:
            broadcast = await uow.repeat.get(broadcast_id)
            if broadcast is not None and schedule.finished(broadcast, now, tz):
                title = broadcast.title
                await switch_off(uow, broadcast, now, tz)
                await uow.commit()
                done.append(title)
        except Exception:  # one broken broadcast never stops the others
            logger.exception("The last day of repeating broadcast %s failed", broadcast_id)
            await uow.rollback()
    return done


def validate_title(raw: str) -> str:
    title = " ".join(raw.split())
    if not title or len(title) > MAX_TITLE:
        raise Notice(f"Название — от 1 до {MAX_TITLE} символов.")
    return title
