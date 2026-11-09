"""Making a repeating broadcast in four steps: message, time, extras, check.

The broadcast is saved (switched off) as soon as its first message arrives, with `step` telling
where the owner stopped: it can be left and continued from the list. «Отмена» deletes it."""

from shop_bot.db.models.repeat import STEPS, RepeatBroadcast
from shop_bot.handlers.admin.common import panel
from shop_bot.handlers.admin.repeat_card import card_panel, list_panel, switch
from shop_bot.handlers.admin.repeat_common import Handler, ask, go, head
from shop_bot.handlers.admin.repeat_extras import extras_panel
from shop_bot.handlers.admin.repeat_msgs import messages_panel, send_preview
from shop_bot.handlers.admin.repeat_when import when_panel
from shop_bot.handlers.context import Ctx
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.services.errors import Notice
from shop_bot.services.lifetime import utc_now
from shop_bot.services.render import Rendered
from shop_bot.services.repeat import describe

FIRST_PROMPT = (
    "Шаг 1 из 4 · Сообщение\n\n"
    "Пришлите сообщение, которое бот будет рассылать: текст, фото или видео с подписью. "
    "Можно с жирным шрифтом, ссылками и премиум-эмодзи.\n\n"
    "Потом можно добавить кнопки-ссылки и тексты на других языках, а ещё одно-два сообщения "
    "— чтобы они уходили по очереди."
)


async def start(ctx: Ctx) -> Rendered:
    """Step 1 before the broadcast exists: wait for its first message."""
    return await ask(ctx, "repeat_msg", FIRST_PROMPT, go("list"), mode="new")


async def review_panel(ctx: Ctx, broadcast: RepeatBroadcast) -> Rendered:
    now, tz = utc_now(), ctx.config.tz
    count = len(await ctx.uow.repeat.messages(broadcast.id))
    parts = [
        f"{head(broadcast, 4, 'Проверка')}«{broadcast.title}»\n{describe.summary(broadcast)}",
        *describe.warning(broadcast),
        "\n".join(
            [
                f"💬 Сообщений: {count}.",
                *describe.extras(broadcast),
                f"⏭ После включения: {describe.first_send(broadcast, now, tz)}.",
            ]
        ),
        "Рассылка пока выключена. Пришлите себе пример и нажмите «▶️ Включить».",
    ]
    bid = broadcast.id
    rows = [
        [cb("👁 Прислать себе пример", go("rtest", bid))],
        [cb("▶️ Включить", go("on", bid), "success")],
        [cb("💾 Оставить выключенной", go("save", bid))],
        [cb("⬅️ Назад", go("prev", bid)), cb("Отмена", go("cancel", bid))],
    ]
    return panel("\n\n".join(parts), rows)


async def step_panel(ctx: Ctx, broadcast: RepeatBroadcast) -> Rendered:
    """The screen of the step the broadcast is on."""
    screens = {
        1: messages_panel,
        2: when_panel,
        3: extras_panel,
        4: review_panel,
    }
    return await screens[broadcast.step](ctx, broadcast)


def _in_wizard(broadcast: RepeatBroadcast) -> None:
    if not 1 <= broadcast.step <= STEPS:
        raise Notice("Эта рассылка уже настроена.")


async def _next(ctx: Ctx, broadcast: RepeatBroadcast, _data: AdmCb) -> Rendered:
    _in_wizard(broadcast)
    broadcast.step = min(broadcast.step + 1, STEPS)
    return await step_panel(ctx, broadcast)


async def _prev(ctx: Ctx, broadcast: RepeatBroadcast, _data: AdmCb) -> Rendered:
    _in_wizard(broadcast)
    broadcast.step = max(broadcast.step - 1, 1)
    return await step_panel(ctx, broadcast)


async def _cancel(ctx: Ctx, broadcast: RepeatBroadcast, _data: AdmCb) -> Rendered:
    _in_wizard(broadcast)
    await ctx.uow.repeat.remove(broadcast)
    screen = await list_panel(ctx)
    screen.toast = "Рассылка не сохранена"
    return screen


async def _on(ctx: Ctx, broadcast: RepeatBroadcast, _data: AdmCb) -> Rendered:
    _in_wizard(broadcast)
    toast = await switch(ctx, broadcast)
    screen = await card_panel(ctx, broadcast)
    screen.toast = toast
    return screen


async def _save(ctx: Ctx, broadcast: RepeatBroadcast, _data: AdmCb) -> Rendered:
    _in_wizard(broadcast)
    broadcast.step = 0
    screen = await card_panel(ctx, broadcast)
    screen.toast = "Сохранено, рассылка выключена"
    return screen


async def _rtest(ctx: Ctx, broadcast: RepeatBroadcast, _data: AdmCb) -> Rendered:
    toast = await send_preview(ctx, broadcast)
    screen = await review_panel(ctx, broadcast)
    screen.toast = toast
    screen.fresh = True  # the screen goes below the examples just sent
    return screen


ACTIONS: dict[str, Handler] = {
    "next": _next,
    "prev": _prev,
    "cancel": _cancel,
    "on": _on,
    "save": _save,
    "rtest": _rtest,
}
