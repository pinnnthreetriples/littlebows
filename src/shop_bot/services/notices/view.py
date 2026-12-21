"""What a notification looks like: its DB screen, with the promo code and its timer below."""

import re
from datetime import datetime, timedelta
from math import ceil

from aiogram.types import MessageEntity

from shop_bot.db.models.notices import AutoNotice, NoticeSend
from shop_bot.db.models.shop import PromoCode
from shop_bot.repos.uow import Uow
from shop_bot.services.entities import load_entities, utf16_len
from shop_bot.services.i18n import BASE, screen_body, using
from shop_bot.services.notices.lines import line_text
from shop_bot.services.notices.rules import discount_size
from shop_bot.services.render import Rendered
from shop_bot.services.screens import compose

Tail = tuple[str, list[MessageEntity]]
PLACEHOLDER = re.compile(r"\{(code|time)\}")
DISCOUNT = "{discount}"


def clock(left: timedelta, seconds: bool) -> str:
    """23:59:59. Rounded up, so it never reads zero too early; without `seconds` to the whole
    minute (23:41:00), for the stretch where the message is edited only once a minute."""
    total = max(1, ceil(left.total_seconds()))
    if not seconds:
        total = ceil(total / 60) * 60
    hours, rest = divmod(total, 3600)
    return f"{hours:02d}:{rest // 60:02d}:{rest % 60:02d}"


def ticking(notice: AutoNotice, send: NoticeSend, now: datetime) -> bool:
    """Whether the timer moves every second now: right after the message came, or near the end."""
    if not notice.timer or send.expires_at is None or send.sent_at is None:
        return False
    fresh = now < send.sent_at + timedelta(minutes=notice.fast_first)
    ending = notice.fast_last > 0 and now >= send.expires_at - timedelta(minutes=notice.fast_last)
    return fresh or ending  # the end too: the ticker shows the burnt code on the very second


def _shift(entity: MessageEntity, moves: list[tuple[int, int]]) -> MessageEntity:
    """`moves`: (utf-16 position, growth) of each replaced placeholder, in order."""
    start = entity.offset + sum(d for at, d in moves if at < entity.offset)
    end = (
        entity.offset
        + entity.length
        + sum(d for at, d in moves if at < entity.offset + entity.length)
    )
    return entity.model_copy(update={"offset": start, "length": max(1, end - start)})


def fill(template: str, code: str, left: str, entities: list[MessageEntity] | None = None) -> Tail:
    """{time} becomes the time left, {code} the code in a monospace a tap copies. The line's own
    formatting (premium emoji, bold) moves along with the text."""
    out, added, moves, last = "", [], [], 0
    for match in PLACEHOLDER.finditer(template):
        out += template[last : match.start()]
        value = code if match.group(1) == "code" else left
        at = utf16_len(template[: match.start()])
        if match.group(1) == "code":
            added.append(MessageEntity(type="code", offset=utf16_len(out), length=utf16_len(code)))
        moves.append((at, utf16_len(value) - utf16_len(match.group(0))))
        out += value
        last = match.end()
    out += template[last:]
    return out, [_shift(e, moves) for e in entities or []] + added


def fill_discount(text: str, size: str, entities: list[MessageEntity]) -> Tail:
    """{discount} in the screen text becomes the size of the promo code, so the text never says
    a different number than the code gives. The text's own formatting moves along with it."""
    moves = [
        (utf16_len(text[: found.start()]), utf16_len(size) - utf16_len(DISCOUNT))
        for found in re.finditer(re.escape(DISCOUNT), text)
    ]
    return text.replace(DISCOUNT, size), [_shift(e, moves) for e in entities]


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
    if not notice.timer:
        return "live"
    return clock(send.expires_at - now, ticking(notice, send, now))


def _line(notice: AutoNotice, name: str, code: str, shown: str) -> Tail:
    text, entities = line_text(notice, name)
    return fill(text, code, shown, load_entities(entities))


def tail(notice: AutoNotice, promo: PromoCode | None, shown: str) -> Tail:
    if promo is None or shown == "plain":
        return "", []
    if shown in {"used", "expired"}:
        return _line(notice, f"{shown}_line", promo.code, "")
    code = _line(notice, "code_line", promo.code, shown)
    timer = _line(notice, "timer_line", promo.code, shown) if notice.timer else ("", [])
    return join([code, timer])


async def render(
    uow: Uow, notice: AutoNotice, promo: PromoCode | None, shown: str, user_id: int
) -> Rendered:
    """The message in the language of `user_id`, whoever is sending it."""
    user = await uow.users.get(user_id)
    with using(user.lang if user is not None and user.lang else BASE):
        text, entities = tail(notice, promo, shown)
        screen = await uow.screens.get(notice.screen_key)
        body = None
        if screen is not None:
            own_text, raw = screen_body(screen)
            size = discount_size(notice) if promo is not None else ""
            body = fill_discount(own_text, size, load_entities(raw))
        return await compose(
            uow, notice.screen_key, tail=text, tail_entities=entities, body=body, as_rich=True
        )
