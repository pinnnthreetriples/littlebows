"""«🔔 Уведомления»: automatic messages the bot sends by itself (services/notices)."""

from collections.abc import Awaitable, Callable
from typing import Any

from aiogram.types import Message

from shop_bot.db.models.notices import AutoNotice
from shop_bot.handlers.admin.common import adm, on_input, panel, section
from shop_bot.handlers.admin.notice_inputs import FIELDS, ask_field
from shop_bot.handlers.admin.notice_pings import pings_block, switch_ping
from shop_bot.handlers.admin.promo_text import tries_line
from shop_bot.handlers.context import Ctx, finish_input
from shop_bot.handlers.ui import show
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import AdmCb, EditCb
from shop_bot.services import admin_journal, main_only
from shop_bot.services.entities import dump_entities
from shop_bot.services.errors import Notice
from shop_bot.services.i18n import LANGS, current
from shop_bot.services.lifetime import utc_now
from shop_bot.services.notices import rules
from shop_bot.services.notices.delivery import deliver
from shop_bot.services.notices.lines import line_text, set_line
from shop_bot.services.promo import SCOPES
from shop_bot.services.render import Rendered, Rows

INTRO = (
    "🔔 Уведомления — сообщения, которые бот присылает сам: например, скидка новичку, "
    "который зашёл и ничего не купил. Каждое приходит человеку один раз.\n\n"
    "Новое уведомление создаётся выключенным: настройте его, пришлите себе пример "
    "и нажмите «✅ Включить»."
)
DISCOUNT = {"promo_value": "%", "promo_hours": " ч"}  # the fields that are money, with units
STOP_SHORT = {"order": "покупка"}


def _go(action: str, notice_id: int = 0, value: str = "") -> str:
    return adm("notices", action, notice_id, value=value)


async def list_panel(ctx: Ctx) -> Rendered:
    notices = await ctx.uow.notices.all()
    rows: Rows = [
        [cb(f"{'✅' if n.enabled else '⏸'} {n.title}", _go("item", n.id))] for n in notices
    ]
    rows.append([cb("➕ Новое уведомление", _go("new"), "success")])
    pings, ping_rows = await pings_block(ctx)
    rows += ping_rows
    rows.append([cb("⬅️ К рассылке", adm("broadcast"))])
    return panel(f"{INTRO}\n\nУведомлений: {len(notices)}.\n\n{pings}", rows)


async def _stats(ctx: Ctx, notice: AutoNotice) -> str:
    counts = await ctx.uow.notices.counts(notice.id)
    sent = sum(n for status, n in counts.items() if status != "failed")
    used = await ctx.uow.notices.promo_uses(notice.id)
    return (
        f"📊 Отправлено: {sent} · таймер идёт: {counts.get('live', 0)} · "
        f"воспользовались промокодом: {used} · не доставлено: {counts.get('failed', 0)}"
    )


def _timer_text(notice: AutoNotice) -> str:
    if not notice.timer:
        return "⏳ Таймер не показывается."
    return (
        f"⏳ Таймер 23:59:59: секунды идут первые {notice.fast_first} мин после прихода и "
        f"последние {notice.fast_last} мин перед сгоранием, в остальное время цифры "
        "меняются раз в минуту (чаще Telegram не даёт)."
    )


def _promo_text(notice: AutoNotice) -> str:
    if notice.promo_value <= 0:
        return "🎟 Промокод: нет (скидка 0 — уведомление без промокода)."
    lines = [
        f"🎟 Промокод: скидка {rules.promo_size(notice)}, личный и одноразовый, сгорает "
        f"через {notice.promo_hours} ч; код вида {notice.promo_prefix}7K2QXP.",
        "✏️ В тексте уведомления напишите {discount} — бот подставит туда этот размер скидки.",
        _timer_text(notice),
    ]
    note = tries_line(notice.promo_value, list(SCOPES))  # its code is for all the goods
    return "\n".join([*lines, note] if note else lines)


async def item_panel(ctx: Ctx, notice: AutoNotice) -> Rendered:
    state = "✅ Включено — бот рассылает его сам." if notice.enabled else "⏸ Выключено."
    text = "\n\n".join(
        [
            f"🔔 «{notice.title}»\n{state}",
            rules.describe(notice, ctx.config.tz),
            _promo_text(notice),
            await _stats(ctx, notice),
        ]
    )
    return panel(text, await _item_rows(ctx, notice))


async def _item_rows(ctx: Ctx, notice: AutoNotice) -> Rows:
    nid = notice.id
    who = "👥 Кому: только новым" if notice.audience == "new" else "👥 Кому: всем"
    stops = [
        cb(f"{'✅' if k in notice.stop_on else '▫️'} {label}", _go("stop", nid, k))
        for k, label in STOP_SHORT.items()
    ]
    screen = await ctx.uow.screens.get(notice.screen_key)
    rows: Rows = [
        [cb("⏸ Выключить" if notice.enabled else "✅ Включить", _go("toggle", nid))],
        [cb("✏️ Название", _go("field", nid, "title"))],
        [cb(f"⏱ Через: {rules.show_delay(notice.delay_minutes)}", _go("field", nid, "delay"))],
        [cb(who, _go("audience", nid))],
        [cb("Не слать, если уже был(а):", _go("item", nid))],
        stops,
    ]
    if screen is not None:
        hub = EditCb(action="hub", screen_id=screen.id).pack()
        rows.append([cb("💬 Текст, картинка и кнопки", hub, "primary")])
    rows += _promo_rows(notice)
    rows.append([cb("👁 Прислать себе пример", _go("test", nid))])
    rows.append([cb("🗑 Удалить", _go("del", nid), "danger")])
    rows.append([cb("⬅️ К уведомлениям", _go("list"))])
    return rows


def _promo_rows(notice: AutoNotice) -> Rows:
    nid = notice.id
    rows: Rows = [[cb(f"🎟 Скидка: {rules.promo_size(notice)}", _go("field", nid, "promo_value"))]]
    if notice.promo_value > 0:
        rows.append(
            [
                cb(f"⌛ Сгорает через: {notice.promo_hours} ч", _go("field", nid, "promo_hours")),
                cb(f"⏳ Таймер: {'вкл' if notice.timer else 'выкл'}", _go("timer", nid)),
            ]
        )
        if notice.timer:
            rows.append(
                [
                    cb(
                        f"⚡ Сек. в начале: {notice.fast_first} мин",
                        _go("field", nid, "fast_first"),
                    ),
                    cb(f"⚡ Сек. в конце: {notice.fast_last} мин", _go("field", nid, "fast_last")),
                ]
            )
        rows.append([cb(f"🔤 Начало кода: {notice.promo_prefix}", _go("field", nid, "prefix"))])
        rows.append([cb("📝 Строки про промокод", _go("lines", nid))])
    return rows


async def lines_panel(_ctx: Ctx, notice: AutoNotice, _data: AdmCb | None = None) -> Rendered:
    text = (
        "Строки под текстом уведомления. {code} — сам промокод (нажатие копирует его), "
        "{time} — сколько осталось, например «23:59:59». Премиум-эмодзи в строках "
        "сохраняются: пришлите строку со своими.\n"
        f"Язык правки: {LANGS[current()]} — меняется в «🎨 Тексты и кнопки».\n\n"
        + "\n".join(f"{FIELDS[k].label}: {line_text(notice, k)[0]}" for k in rules.LINES)
    )
    rows: Rows = [[cb(f"✏️ {FIELDS[k].label}", _go("field", notice.id, k))] for k in rules.LINES]
    rows.append([cb("⬅️ Назад", _go("item", notice.id))])
    return panel(text, rows)


async def _get(ctx: Ctx, notice_id: int) -> AutoNotice:
    notice = await ctx.uow.notices.get(notice_id)
    if notice is None:
        raise Notice("Уведомление не найдено.")
    return notice


async def _delete_ask(_ctx: Ctx, notice: AutoNotice, _data: AdmCb) -> Rendered:
    sure = [
        [cb("Да, удалить", _go("delok", notice.id), "danger")],
        [cb("Нет", _go("item", notice.id))],
    ]
    return panel(f"Удалить уведомление «{notice.title}»?", sure)


async def _delete(ctx: Ctx, notice: AutoNotice, _data: AdmCb) -> Rendered:
    admin_journal.note(ctx.uow, ctx.user_id, "notice_delete", f"«{notice.title}»")
    await rules.remove(ctx.uow, notice)
    return await list_panel(ctx)


async def _field(ctx: Ctx, notice: AutoNotice, data: AdmCb) -> Rendered:
    return await ask_field(ctx, notice, data.value)


Panel = Callable[[Ctx, AutoNotice, AdmCb], Awaitable[Rendered]]
PANELS: dict[str, Panel] = {
    "field": _field,
    "lines": lines_panel,
    "del": _delete_ask,
    "delok": _delete,
}


def _toggle(ctx: Ctx, notice: AutoNotice, _data: AdmCb) -> str:
    rules.switch(notice, utc_now())
    states = ("выключено", "включено") if notice.enabled else ("включено", "выключено")
    admin_journal.note(ctx.uow, ctx.user_id, "notice_edit", f"«{notice.title}»", *states)
    return "Включено" if notice.enabled else "Выключено"


def _audience(_ctx: Ctx, notice: AutoNotice, _data: AdmCb) -> str:
    rules.set_audience(notice, "all" if notice.audience == "new" else "new", utc_now())
    return "Только новым" if notice.audience == "new" else "Всем, и тем, кто уже в базе"


def _stop(_ctx: Ctx, notice: AutoNotice, data: AdmCb) -> str:
    rules.toggle_stop(notice, data.value)
    return "Условие изменено"


def _timer(_ctx: Ctx, notice: AutoNotice, _data: AdmCb) -> str:
    notice.timer = not notice.timer
    return "Таймер включён" if notice.timer else "Таймер выключен"


# Switches on the card: each changes the rule and returns its toast.
SWITCHES: dict[str, Callable[[Ctx, AutoNotice, AdmCb], str]] = {
    "toggle": _toggle,
    "audience": _audience,
    "stop": _stop,
    "timer": _timer,
}


async def _test(ctx: Ctx, notice: AutoNotice) -> Rendered:
    if not await deliver(ctx.uow, ctx.bot, ctx.config, notice, ctx.user_id, test=True):
        raise Notice("Не удалось отправить пример.")
    screen = await item_panel(ctx, notice)
    screen.toast = "Пример отправлен вам отдельным сообщением"
    screen.fresh = True  # the card goes below the example just sent
    return screen


@section("notices")
async def notices_section(ctx: Ctx, data: AdmCb) -> Rendered:
    if data.action in ("list", "ping"):
        toast = await switch_ping(ctx, data.value) if data.action == "ping" else None
        screen = await list_panel(ctx)
        screen.toast = toast
        return screen
    notice = await rules.create(ctx.uow) if data.action == "new" else await _get(ctx, data.item_id)
    # An example gives the admin a real code too; switching the notification off stays open to all.
    if data.action in {*SWITCHES, "test"} and not (data.action == "toggle" and notice.enabled):
        main_only.require_discount(ctx.config, ctx.user_id, notice.promo_value)
    if data.action in PANELS:
        return await PANELS[data.action](ctx, notice, data)
    if data.action == "test":
        return await _test(ctx, notice)
    switch = SWITCHES.get(data.action)
    toast = switch(ctx, notice, data) if switch else None
    screen = await item_panel(ctx, notice)
    screen.toast = toast
    return screen


@on_input("notice_field")
async def on_notice_field(message: Message, ctx: Ctx, payload: dict[str, Any]) -> None:
    notice = await _get(ctx, int(payload["item_id"]))
    field = FIELDS[str(payload["field"])]
    value = field.parse(message.text or "", notice)
    if field.attr == "promo_value":
        main_only.require_discount(ctx.config, ctx.user_id, max(value, notice.promo_value))
    if field.attr in rules.LINES:
        set_line(notice, field.attr, str(value), dump_entities(message.entities))
        ctx.translate("line", notice.id, field.attr)
    else:
        before = getattr(notice, field.attr)
        setattr(notice, field.attr, value)
        if field.attr in DISCOUNT:
            target, unit = f"«{notice.title}»: {field.label}", DISCOUNT[field.attr]
            values = f"{before}{unit}", f"{value}{unit}"
            admin_journal.changed(ctx.uow, ctx.user_id, "notice_edit", target, *values)
    await finish_input(ctx)
    await ctx.uow.flush()
    screen = (
        await lines_panel(ctx, notice)
        if field.attr in rules.LINES
        else await item_panel(ctx, notice)
    )
    await show(message, screen, ctx)
