"""The list of repeating broadcasts and the card of one: its state, next send and controls."""

from shop_bot.db.models.repeat import RepeatBroadcast
from shop_bot.handlers.admin.common import adm, panel
from shop_bot.handlers.admin.repeat_common import Handler, go
from shop_bot.handlers.context import Ctx
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.services import admin_journal
from shop_bot.services.errors import Notice
from shop_bot.services.lifetime import utc_now
from shop_bot.services.render import Rendered, Rows
from shop_bot.services.repeat import describe, manage, runner

INTRO = (
    "🔁 Повторяющиеся рассылки — сообщения, которые бот сам шлёт всем пользователям по "
    "расписанию: например, акция каждые 3 часа или напоминание каждый день в 12:00.\n\n"
    "Новая рассылка создаётся выключенной: проверьте её, пришлите себе пример и нажмите "
    "«▶️ Включить»."
)


def item_label(b: RepeatBroadcast) -> str:
    if b.step:
        return f"📝 {b.title[:28]} — не закончена"
    icon = "▶️" if b.enabled else "⏸"
    return f"{icon} {b.title[:28]} — {describe.when_short(b)}"


async def list_panel(ctx: Ctx) -> Rendered:
    items = await ctx.uow.repeat.all()
    rows: Rows = [[cb(item_label(b), go("item", b.id))] for b in items]
    rows.append([cb("➕ Новая рассылка", go("new"), "success")])
    rows.append([cb("⬅️ К рассылке", adm("broadcast"))])
    on = sum(1 for b in items if b.enabled)
    return panel(f"{INTRO}\n\nРассылок: {len(items)}, включено: {on}.", rows)


async def card_panel(ctx: Ctx, broadcast: RepeatBroadcast) -> Rendered:
    tz, now = ctx.config.tz, utc_now()
    slots = await ctx.uow.repeat.slots(broadcast.id)
    count = len(await ctx.uow.repeat.messages(broadcast.id))
    state = (
        "▶️ Включена: бот шлёт её сам."
        if broadcast.enabled
        else "⏸ На паузе: ничего не отправляется."
    )
    turn = "по очереди, по кругу" if count > 1 else "одно"
    parts = [
        f"🔁 «{broadcast.title}»\n{state}",
        describe.sentence(broadcast, tz),
        *describe.warning(broadcast),
        "\n".join(describe.next_lines(broadcast, slots, now, tz)),
        "\n".join([f"💬 Сообщений: {count} ({turn}).", *describe.extras(broadcast)]),
        describe.counters(broadcast, tz),
    ]
    return panel("\n\n".join(parts), _rows(broadcast))


def _rows(broadcast: RepeatBroadcast) -> Rows:
    bid = broadcast.id
    toggle = cb("⏸ Пауза" if broadcast.enabled else "▶️ Включить", go("toggle", bid))
    return [
        [toggle, cb("📨 Отправить сейчас", go("now", bid))],
        [cb("💬 Сообщение", go("msgs", bid)), cb("⏱ Когда", go("when", bid))],
        [cb("⚙️ Дополнительно", go("extras", bid)), cb("📊 Статистика", go("stats", bid))],
        [cb("🗑 Удалить", go("del", bid), "danger")],
        [cb("⬅️ Назад", go("list"))],
    ]


async def _stats(ctx: Ctx, broadcast: RepeatBroadcast, _data: AdmCb) -> Rendered:
    tz, now = ctx.config.tz, utc_now()
    slots = await ctx.uow.repeat.slots(broadcast.id)
    text = "\n\n".join(
        [
            f"📊 Статистика · «{broadcast.title}»",
            describe.counters(broadcast, tz),
            "\n".join(describe.next_lines(broadcast, slots, now, tz)),
            "Заблокировавшие бота пропускаются в следующих отправках.",
        ]
    )
    return panel(text, [[cb("⬅️ Назад", go("item", broadcast.id))]])


def note_switch(ctx: Ctx, broadcast: RepeatBroadcast) -> None:
    states = ("на паузе", "включена") if broadcast.enabled else ("включена", "на паузе")
    admin_journal.note(ctx.uow, ctx.user_id, "repeat_edit", f"«{broadcast.title}»", *states)


async def switch(ctx: Ctx, broadcast: RepeatBroadcast) -> str:
    """Pauses a running broadcast or switches a paused one on; returns the toast."""
    now, tz = utc_now(), ctx.config.tz
    if broadcast.enabled:
        await manage.switch_off(ctx.uow, broadcast, now, tz)
        note_switch(ctx, broadcast)
        return "Рассылка на паузе"
    await manage.switch_on(ctx.uow, broadcast, now, tz)
    note_switch(ctx, broadcast)
    if broadcast.mode == "interval" and ctx.maker is not None:
        maker, bot, config = ctx.maker, ctx.bot, ctx.config
        ctx.uow.after_commit(lambda: runner.kick(maker, bot, config))  # the first send is at once
        return "Включена: первое сообщение уходит сейчас"
    return "Включена"


async def _toggle(ctx: Ctx, broadcast: RepeatBroadcast, _data: AdmCb) -> Rendered:
    toast = await switch(ctx, broadcast)
    screen = await card_panel(ctx, broadcast)
    screen.toast = toast
    return screen


async def _now_ask(ctx: Ctx, broadcast: RepeatBroadcast, _data: AdmCb) -> Rendered:
    people = len(await ctx.uow.users.audience())
    sure = [
        [cb("Да, отправить", go("nowok", broadcast.id), "success")],
        [cb("Нет", go("item", broadcast.id))],
    ]
    text = (
        f"Отправить сообщение прямо сейчас всем ({people})? Отменить это после запуска нельзя.\n"
        "Расписание не изменится: следующая отправка пройдёт в своё время."
    )
    return panel(text, sure)


async def _now(ctx: Ctx, broadcast: RepeatBroadcast, _data: AdmCb) -> Rendered:
    await runner.send_now(ctx.uow, ctx.bot, ctx.maker, broadcast, ctx.config.webapp_url)
    admin_journal.note(ctx.uow, ctx.user_id, "broadcast", f"«{broadcast.title}», вне расписания")
    screen = await card_panel(ctx, broadcast)
    screen.toast = "Отправка началась. Расписание не изменилось"
    return screen


async def _delete_ask(_ctx: Ctx, broadcast: RepeatBroadcast, _data: AdmCb) -> Rendered:
    sure = [
        [cb("Да, удалить", go("delok", broadcast.id), "danger")],
        [cb("Нет", go("item", broadcast.id))],
    ]
    text = f"Удалить рассылку «{broadcast.title}»? Её сообщения и расписание пропадут."
    return panel(text, sure)


async def _delete(ctx: Ctx, broadcast: RepeatBroadcast, _data: AdmCb) -> Rendered:
    if runner.busy(broadcast.id):
        raise Notice("Рассылка сейчас отправляется. Удалить её можно, когда отправка закончится.")
    admin_journal.note(ctx.uow, ctx.user_id, "repeat_delete", f"«{broadcast.title}»")
    await ctx.uow.repeat.remove(broadcast)
    return await list_panel(ctx)


ACTIONS: dict[str, Handler] = {
    "stats": _stats,
    "toggle": _toggle,
    "now": _now_ask,
    "nowok": _now,
    "del": _delete_ask,
    "delok": _delete,
}
