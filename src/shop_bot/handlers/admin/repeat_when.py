"""«⏱ Когда»: the schedule of a repeating broadcast, in its two modes."""

from shop_bot.db.models.repeat import MODES, RepeatBroadcast
from shop_bot.handlers.admin.common import panel
from shop_bot.handlers.admin.repeat_common import Handler, ask, draft_note, footer, go, head
from shop_bot.handlers.context import Ctx
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.services.errors import Notice
from shop_bot.services.i18n import LANGS
from shop_bot.services.lifetime import utc_now
from shop_bot.services.notices.rules import show_delay
from shop_bot.services.render import Rendered, Rows
from shop_bot.services.repeat import describe, manage

INTERVAL_PROMPT = (
    "Как часто слать? Напишите, например: 20м, 3ч, 1д или 1д 12ч. Можно от 1 минуты.\n"
    "Отсчёт идёт от включения рассылки: первое сообщение уйдёт сразу."
)


def _time_prompt(ctx: Ctx) -> str:
    return (
        f"Во сколько слать? Время по часам магазина ({ctx.config.timezone}). "
        "Напишите, например: 12:00 или 9:30."
    )


async def when_panel(ctx: Ctx, broadcast: RepeatBroadcast) -> Rendered:
    slots = await ctx.uow.repeat.slots(broadcast.id)
    parts = [describe.sentence(broadcast, ctx.config.tz), *describe.warning(broadcast)]
    parts.append("\n".join(describe.next_lines(broadcast, slots, utc_now(), ctx.config.tz)))
    text = head(broadcast, 2, "Когда слать") + draft_note(broadcast) + "\n\n".join(parts)
    return panel(text, [*_rows(broadcast), *footer(broadcast, 2, go("item", broadcast.id))])


def _rows(broadcast: RepeatBroadcast) -> Rows:
    bid, daily = broadcast.id, broadcast.mode == "daily"
    rows: Rows = [
        [
            cb(f"{'' if daily else '✅ '}🔁 Каждые N", go("mode", bid, "interval")),
            cb(f"{'✅ ' if daily else ''}📅 В заданное время", go("mode", bid, "daily")),
        ]
    ]
    if not daily:
        interval = show_delay(broadcast.interval_minutes)
        return [*rows, [cb(f"⏱ Интервал: {interval}", go("interval", bid))]]
    days = [
        cb(f"{'✅' if n in broadcast.weekdays else '▫️'} {name}", go("day", bid, str(n)))
        for n, name in enumerate(describe.DAYS)
    ]
    return [
        *rows,
        days[:4],
        days[4:],
        [cb(f"🕒 Время: {broadcast.at_time}", go("time", bid))],
        [cb(f"🌍 Другое время для языков ({len(broadcast.lang_times)})", go("ltimes", bid))],
    ]


async def replan(ctx: Ctx, broadcast: RepeatBroadcast) -> None:
    """A changed schedule moves the planned sends: of a running broadcast, a full interval on."""
    await manage.plan(ctx.uow, broadcast, utc_now(), ctx.config.tz)


async def _when(ctx: Ctx, broadcast: RepeatBroadcast, _data: AdmCb) -> Rendered:
    return await when_panel(ctx, broadcast)


async def _mode(ctx: Ctx, broadcast: RepeatBroadcast, data: AdmCb) -> Rendered:
    if data.value not in MODES:
        raise Notice("Неизвестный режим.")
    broadcast.mode = data.value
    await replan(ctx, broadcast)
    return await when_panel(ctx, broadcast)


async def _interval(ctx: Ctx, broadcast: RepeatBroadcast, _data: AdmCb) -> Rendered:
    now = f"Сейчас: каждые {show_delay(broadcast.interval_minutes)}.\n\n"
    return await ask(
        ctx,
        "repeat_interval",
        now + INTERVAL_PROMPT,
        go("when", broadcast.id),
        item_id=broadcast.id,
    )


async def _day(ctx: Ctx, broadcast: RepeatBroadcast, data: AdmCb) -> Rendered:
    if not data.value.isdigit() or int(data.value) > 6:
        raise Notice("Неизвестный день.")
    days = set(broadcast.weekdays) ^ {int(data.value)}
    if not days:
        raise Notice("Нужен хотя бы один день недели.")
    broadcast.weekdays = sorted(days)
    await replan(ctx, broadcast)
    return await when_panel(ctx, broadcast)


async def _time(ctx: Ctx, broadcast: RepeatBroadcast, _data: AdmCb) -> Rendered:
    prompt = f"Сейчас: {broadcast.at_time}.\n\n{_time_prompt(ctx)}"
    return await ask(ctx, "repeat_time", prompt, go("when", broadcast.id), item_id=broadcast.id)


async def langs_panel(ctx: Ctx, broadcast: RepeatBroadcast) -> Rendered:
    text = (
        "🌍 Другое время для языков. У людей с таким языком рассылка придёт в своё время, "
        f"у остальных — в {broadcast.at_time}.\n"
        "Часовых поясов людей бот не знает: время считается по часам магазина."
    )
    buttons = [
        cb(
            f"{name} — {broadcast.lang_times.get(code, 'как у всех')}",
            go("ltime", broadcast.id, code),
        )
        for code, name in LANGS.items()
    ]
    rows = [buttons[i : i + 2] for i in range(0, len(buttons), 2)]
    rows.append([cb("⬅️ Назад", go("when", broadcast.id))])
    return panel(text, rows)


async def _ltimes(ctx: Ctx, broadcast: RepeatBroadcast, _data: AdmCb) -> Rendered:
    return await langs_panel(ctx, broadcast)


async def _ltime(ctx: Ctx, broadcast: RepeatBroadcast, data: AdmCb) -> Rendered:
    if data.value not in LANGS:
        raise Notice("Неизвестный язык.")
    own = broadcast.lang_times.get(data.value)
    prompt = (
        f"Во сколько слать людям с языком {LANGS[data.value]}? "
        f"Сейчас: {own or f'как у всех, в {broadcast.at_time}'}.\n\n"
        "Напишите, например: 10:00. «-» — убрать, будет общее время."
    )
    return await ask(
        ctx,
        "repeat_ltime",
        prompt,
        go("ltimes", broadcast.id),
        item_id=broadcast.id,
        lang=data.value,
    )


ACTIONS: dict[str, Handler] = {
    "when": _when,
    "mode": _mode,
    "interval": _interval,
    "day": _day,
    "time": _time,
    "ltimes": _ltimes,
    "ltime": _ltime,
}
