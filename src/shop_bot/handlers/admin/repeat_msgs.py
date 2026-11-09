"""The messages of a repeating broadcast: the list, one message, its languages and link buttons."""

from shop_bot.db.models.repeat import RepeatBroadcast, RepeatMessage
from shop_bot.handlers.admin.common import panel
from shop_bot.handlers.admin.repeat_common import (
    Handler,
    ask,
    draft_note,
    footer,
    go,
    head,
    message_of,
)
from shop_bot.handlers.context import Ctx
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.services.errors import Notice
from shop_bot.services.i18n import BASE, LANGS
from shop_bot.services.render import Rendered, Rows
from shop_bot.services.repeat import content as texts
from shop_bot.services.repeat import manage, runner

LINKS_PROMPT = (
    "Пришлите кнопки-ссылки под сообщением, по одной в строке:\n"
    "Текст кнопки | https://ссылка\n\n"
    "Например:\nСкидка 20% | https://example.com/sale\n\n«-» — убрать кнопки."
)


async def messages_panel(ctx: Ctx, broadcast: RepeatBroadcast) -> Rendered:
    messages = await ctx.uow.repeat.messages(broadcast.id)
    turn = (
        f"Их {len(messages)}: они уходят по очереди, по кругу (1, 2, 3, 1, 2…)."
        if len(messages) > 1
        else "Оно одно: уходит каждый раз."
    )
    text = head(broadcast, 1, "Сообщение") + draft_note(broadcast) + turn
    text += "\nНажмите на сообщение, чтобы добавить кнопки-ссылки и другие языки."
    rows: Rows = [
        [cb(f"{n}. {texts.label(m)}", go("msg", broadcast.id, str(m.id)))]
        for n, m in enumerate(messages, 1)
    ]
    rows.append([cb("➕ Добавить сообщение", go("add", broadcast.id))])
    rows.append([cb("👁 Прислать себе пример", go("test", broadcast.id))])
    return panel(text, [*rows, *footer(broadcast, 1, go("item", broadcast.id))])


def _buttons_line(message: RepeatMessage) -> str:
    if not message.buttons:
        return "🔗 Кнопок-ссылок нет."
    return "🔗 Кнопки: " + ", ".join(b["text"] for b in message.buttons)


async def message_panel(ctx: Ctx, broadcast: RepeatBroadcast, message: RepeatMessage) -> Rendered:
    mid = str(message.id)
    shown = message.text.strip()[:300] or "без текста"
    text = head(broadcast, 1, "Сообщение") + draft_note(broadcast)
    text += (
        f"{texts.ICONS[message.kind]} {texts.KIND_NAMES[message.kind].capitalize()}: {shown}\n\n"
    )
    text += f"{_buttons_line(message)}\n🌐 {texts.variants_line(message)}\n"
    text += "Языкам без своего текста уйдёт английский вариант, если он есть, иначе основной."
    rows: Rows = [
        [cb("🔗 Кнопки-ссылки", go("links", broadcast.id, mid))],
        [cb("🌐 Перевести автоматически", go("auto", broadcast.id, mid))],
        [cb("🌐 Текст на другом языке", go("langs", broadcast.id, mid))],
        [cb("✏️ Заменить сообщение", go("replace", broadcast.id, mid))],
    ]
    if len(await ctx.uow.repeat.messages(broadcast.id)) > 1:
        rows.append([cb("🗑 Убрать это сообщение", go("rmmsg", broadcast.id, mid), "danger")])
    rows.append([cb("⬅️ К сообщениям", go("msgs", broadcast.id))])
    if broadcast.step == 1:
        rows.append([cb("➕ Добавить ещё сообщение", go("add", broadcast.id))])
        rows.extend(footer(broadcast, 1, go("msgs", broadcast.id)))
    return panel(text, rows)


async def _msgs(ctx: Ctx, broadcast: RepeatBroadcast, _data: AdmCb) -> Rendered:
    return await messages_panel(ctx, broadcast)


async def _msg(ctx: Ctx, broadcast: RepeatBroadcast, data: AdmCb) -> Rendered:
    return await message_panel(ctx, broadcast, await message_of(ctx, broadcast, data.value))


async def _add(ctx: Ctx, broadcast: RepeatBroadcast, _data: AdmCb) -> Rendered:
    prompt = (
        "Пришлите ещё одно сообщение: текст, фото или видео с подписью. "
        "Оно встанет в очередь после остальных."
    )
    return await ask(
        ctx, "repeat_msg", prompt, go("msgs", broadcast.id), mode="add", item_id=broadcast.id
    )


async def _replace(ctx: Ctx, broadcast: RepeatBroadcast, data: AdmCb) -> Rendered:
    message = await message_of(ctx, broadcast, data.value)
    prompt = "Пришлите новое сообщение: текст, фото или видео с подписью. Оно заменит это."
    back = go("msg", broadcast.id, str(message.id))
    return await ask(
        ctx, "repeat_msg", prompt, back, mode="replace", item_id=broadcast.id, message_id=message.id
    )


async def _langs(ctx: Ctx, broadcast: RepeatBroadcast, data: AdmCb) -> Rendered:
    message = await message_of(ctx, broadcast, data.value)
    flags = [
        cb(
            f"{'✅ ' if code in message.variants else ''}{name}",
            go("variant", broadcast.id, f"{message.id}-{code}"),
        )
        for code, name in LANGS.items()
        if code != BASE  # the main message is the Russian one
    ]
    rows = [flags[i : i + 2] for i in range(0, len(flags), 2)]
    rows.append([cb("⬅️ Назад", go("msg", broadcast.id, str(message.id)))])
    return panel("Для какого языка прислать свой вариант? ✅ — уже есть, новый заменит его.", rows)


async def _variant(ctx: Ctx, broadcast: RepeatBroadcast, data: AdmCb) -> Rendered:
    message = await message_of(ctx, broadcast, data.value)
    lang = data.value.partition("-")[2]
    if lang not in LANGS or lang == BASE:
        raise Notice("Неизвестный язык.")
    prompt = f"Пришлите вариант для языка {LANGS[lang]}: текст, фото или видео с подписью."
    back = go("langs", broadcast.id, str(message.id))
    return await ask(
        ctx,
        "repeat_msg",
        prompt,
        back,
        mode="variant",
        item_id=broadcast.id,
        message_id=message.id,
        lang=lang,
    )


async def _auto(ctx: Ctx, broadcast: RepeatBroadcast, data: AdmCb) -> Rendered:
    message = await message_of(ctx, broadcast, data.value)
    await texts.translate_variants(message, ctx.config)
    screen = await message_panel(ctx, broadcast, message)
    screen.toast = "Переведено на все языки, где своего текста не было"
    return screen


async def _links(ctx: Ctx, broadcast: RepeatBroadcast, data: AdmCb) -> Rendered:
    message = await message_of(ctx, broadcast, data.value)
    back = go("msg", broadcast.id, str(message.id))
    return await ask(
        ctx, "repeat_links", LINKS_PROMPT, back, item_id=broadcast.id, message_id=message.id
    )


async def _remove_ask(ctx: Ctx, broadcast: RepeatBroadcast, data: AdmCb) -> Rendered:
    message = await message_of(ctx, broadcast, data.value)
    sure = [
        [cb("Да, убрать", go("rmok", broadcast.id, str(message.id)), "danger")],
        [cb("Нет", go("msg", broadcast.id, str(message.id)))],
    ]
    return panel(f"Убрать сообщение «{texts.label(message)}» из рассылки?", sure)


async def _remove(ctx: Ctx, broadcast: RepeatBroadcast, data: AdmCb) -> Rendered:
    message = await message_of(ctx, broadcast, data.value)
    await manage.remove_message(ctx.uow, broadcast, message)
    return await messages_panel(ctx, broadcast)


async def send_preview(ctx: Ctx, broadcast: RepeatBroadcast) -> str:
    """Sends the admin every message of the broadcast, as a person sees it; returns the toast."""
    user = await ctx.uow.users.get(ctx.user_id)
    messages = await ctx.uow.repeat.messages(broadcast.id)
    count = await runner.preview(ctx.bot, ctx.user_id, messages, user.lang if user else None)
    return f"Пример отправлен вам отдельным сообщением ({count} шт.)"


async def _test(ctx: Ctx, broadcast: RepeatBroadcast, _data: AdmCb) -> Rendered:
    toast = await send_preview(ctx, broadcast)
    screen = await messages_panel(ctx, broadcast)
    screen.toast = toast
    screen.fresh = True  # the screen goes below the examples just sent
    return screen


ACTIONS: dict[str, Handler] = {
    "msgs": _msgs,
    "msg": _msg,
    "add": _add,
    "replace": _replace,
    "langs": _langs,
    "variant": _variant,
    "auto": _auto,
    "links": _links,
    "rmmsg": _remove_ask,
    "rmok": _remove,
    "test": _test,
}
