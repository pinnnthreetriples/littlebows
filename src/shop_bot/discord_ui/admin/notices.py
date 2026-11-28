"""«🔔 Автоуведомления» in Discord: the rules of the messages the shop sends by itself.

The cards of the Telegram section (`handlers/admin/notices.py`) are used as they are; the list
is numbered, the typed values are modals (the line texts keep the notification's own formatting
unless they are changed), and «Прислать себе пример» shows the message in the panel (the
Telegram one sends it to the admin's chat). Who gets a notification, and when, is the delivery
service's (`services/notices`), not the panel's."""

from dataclasses import replace
from datetime import timedelta

from shop_bot.db.models.notices import AutoNotice, NoticeSend
from shop_bot.db.models.shop import PromoCode
from shop_bot.discord_ui.admin.fit import finalize
from shop_bot.discord_ui.admin.forms import FORMS, SPLIT, Form, form
from shop_bot.discord_ui.admin.numbered import numbered
from shop_bot.discord_ui.admin.registry import asection
from shop_bot.discord_ui.reply import Reply
from shop_bot.handlers.admin.common import SECTIONS
from shop_bot.handlers.admin.notice_inputs import FIELDS
from shop_bot.handlers.admin.notices import _get, _go, item_panel, lines_panel
from shop_bot.handlers.context import Ctx as TgCtx
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.services.lifetime import utc_now
from shop_bot.services.notices import rules
from shop_bot.services.notices.lines import line_text, set_line
from shop_bot.services.notices.view import render, state
from shop_bot.services.render import BtnSpec, Rendered

SPLIT["notice_field"] = "field"
FORMS.update(
    {
        f"notice_field.{name}": Form(
            field.label,
            field.label,
            field.prompt[:100],
            paragraph=field.attr in rules.LINES,
            length=300 if field.attr in rules.LINES else 64,
            arg_key="item_id",
        )
        for name, field in FIELDS.items()
    }
)


def _value(notice: AutoNotice, name: str) -> str:
    """What a field holds now, as it is typed."""
    field = FIELDS[name]
    if name == "delay":
        return rules.show_delay(notice.delay_minutes)
    if field.attr in rules.LINES:
        return line_text(notice, field.attr)[0]
    return str(getattr(notice, field.attr) or "")


def _plain(screen: Rendered) -> Rendered:
    """The card without «Не слать, если уже был(а):», a caption that is a button in Telegram:
    the stop conditions say it themselves."""
    rows = []
    for row in screen.rows:
        line = [replace(b, text=_stop(b)) for b in row if not b.text.startswith("Не слать")]
        if line:
            rows.append(line)
    return replace(screen, rows=rows)


def _stop(button: BtnSpec) -> str:
    if ":stop:" not in str(button.callback):
        return button.text
    return f"{button.text[:2]} не слать, если была {button.text[3:]}"


async def _sample(tg: TgCtx, notice: AutoNotice) -> Rendered:
    """The notification as a person gets it, with a sample promo code and its timer."""
    now = utc_now()
    promo = None
    if notice.promo_value > 0:
        promo = PromoCode(code=f"{notice.promo_prefix}7K2QXP"[:32], percent=notice.promo_value)
        promo.uses = 0
    entry = NoticeSend(notice_id=notice.id, user_id=tg.user_id, sent_at=now)
    entry.expires_at = now + timedelta(hours=notice.promo_hours) if promo else None
    shown = await render(tg.uow, notice, promo, state(notice, entry, promo, now), tg.user_id)
    back = cb("⬅️ К уведомлению", _go("item", notice.id))
    return replace(shown, rows=[*shown.rows, [back]])


@asection("notices")
async def notices(tg: TgCtx, data: AdmCb) -> Reply:
    if data.action == "test":
        return finalize(await _sample(tg, await _get(tg, data.item_id)))
    reply = await SECTIONS["notices"](tg, data)
    pending = await tg.get("admin_input")
    if pending and pending.get("kind") == "notice_field":
        notice = await _get(tg, int(pending["item_id"]))
        shown = _value(notice, str(pending["field"]))
        await tg.put(admin_input={**pending, "default": shown, "title": notice.title[:45]})
    if not isinstance(reply, Rendered):
        return reply
    if data.action in ("list", "delok"):
        return numbered(reply, "notices", "item")
    return _plain(reply)


def _notice_form(name: str) -> None:
    async def work(tg: TgCtx, arg: int, text: str) -> Reply:
        notice = await _get(tg, arg)
        field = FIELDS[name]
        value = field.parse(text, notice)
        if field.attr in rules.LINES:
            if text != line_text(notice, field.attr)[0]:  # a changed line loses its formatting
                set_line(notice, field.attr, str(value), [])
                tg.translate("line", notice.id, field.attr)
        else:
            setattr(notice, field.attr, value)
        await tg.uow.flush()
        lines = field.attr in rules.LINES
        return finalize(await (lines_panel if lines else item_panel)(tg, notice))

    form(f"notice_field.{name}")(work)


for _name in FIELDS:
    _notice_form(_name)
