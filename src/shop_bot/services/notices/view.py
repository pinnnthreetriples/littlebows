"""What a notification looks like: its DB screen, with the promo code and its timer below."""

from datetime import datetime

from aiogram.types import MessageEntity

from shop_bot.db.models.notices import AutoNotice, NoticeSend
from shop_bot.db.models.shop import PromoCode
from shop_bot.repos.uow import Uow
from shop_bot.services.entities import utf16_len
from shop_bot.services.notices.rules import time_left
from shop_bot.services.render import Rendered
from shop_bot.services.screens import compose

Tail = tuple[str, list[MessageEntity]]


def fill(template: str, code: str, left: str) -> Tail:
    """{time} becomes the time left, {code} the code, in a monospace a tap copies."""
    text = template.replace("{time}", left)
    before, found, after = text.partition("{code}")
    if not found:
        return text, []
    entity = MessageEntity(type="code", offset=utf16_len(before), length=utf16_len(code))
    return before + code + after.replace("{code}", code), [entity]


def join(parts: list[Tail]) -> Tail:
    text, entities = "", []
    for part, part_entities in parts:
        if not part:
            continue
        lead = utf16_len(text + "\n") if text else 0
        entities += [e.model_copy(update={"offset": e.offset + lead}) for e in part_entities]
        text = f"{text}\n{part}" if text else part
    return text, entities


def state(notice: AutoNotice, send: NoticeSend, promo: PromoCode | None, now: datetime) -> str:
    """What the message shows now; a change means it is edited. "used" and "expired" are final."""
    if promo is None or send.expires_at is None:
        return "plain"
    if promo.uses > 0:
        return "used"
    if now >= send.expires_at:
        return "expired"
    return time_left(send.expires_at - now) if notice.timer else "live"


def tail(notice: AutoNotice, promo: PromoCode | None, shown: str) -> Tail:
    if promo is None or shown == "plain":
        return "", []
    if shown == "used":
        return notice.used_line, []
    if shown == "expired":
        return notice.expired_line, []
    code = fill(notice.code_line, promo.code, shown)
    timer = fill(notice.timer_line, promo.code, shown) if notice.timer else ("", [])
    return join([code, timer])


async def render(uow: Uow, notice: AutoNotice, promo: PromoCode | None, shown: str) -> Rendered:
    text, entities = tail(notice, promo, shown)
    return await compose(uow, notice.screen_key, tail=text, tail_entities=entities)
