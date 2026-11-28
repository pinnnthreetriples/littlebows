import asyncio
from collections.abc import Callable
from contextlib import suppress
from typing import Any

from aiogram import Bot
from aiogram.exceptions import TelegramAPIError
from aiogram.types import InlineKeyboardMarkup, Message

from shop_bot.handlers.admin.common import (
    AdminInput,
    adm,
    finish_input,
    on_input,
    panel,
    section,
)
from shop_bot.handlers.admin.link_picker import OWN_PROMPT, parse_own, picker
from shop_bot.handlers.context import Ctx
from shop_bot.handlers.ui import put_screen, show
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.repos.uow import Uow
from shop_bot.services import link_buttons
from shop_bot.services.broadcast import (
    Report,
    merge,
    message_for,
    send_all,
    send_screens,
    split_by_platform,
)
from shop_bot.services.entities import dump_entities, load_entities
from shop_bot.services.errors import Notice
from shop_bot.services.i18n import BASE, LANGS
from shop_bot.services.identity import is_discord
from shop_bot.services.render import Rendered, Rows
from shop_bot.services.repeat.content import screen as discord_screen
from shop_bot.services.translate import TranslateError, translate_all

_tasks: set[asyncio.Task] = set()
ONE_OFF_HINT = (
    "📨 Разовая рассылка\n\n"
    "Что это: одно сообщение уходит всем пользователям бота прямо сейчас, один раз.\n"
    "Пример: «Скидка 20% до воскресенья!»\n\n"
    "Как сделать:\n"
    "1. Пришлите сюда сообщение: текст, фото или видео с подписью.\n"
    "2. Проверьте, добавьте кнопки-ссылки и перевод.\n"
    "3. Нажмите «Отправить всем».\n\n"
    "⚠️ Отменить после запуска нельзя."
)


async def _draft(ctx: Ctx) -> dict[str, Any]:
    draft = await ctx.get("broadcast")
    if not draft:
        raise Notice("Сначала пришлите сообщение для рассылки.")
    return {"variants": {}, "variant_content": {}} | dict(
        draft
    )  # a draft kept from before languages has none


async def _ask(ctx: Ctx, kind: str, prompt: str, **extra: str) -> Rendered:
    await ctx.state.set_state(AdminInput.value)
    await ctx.put(admin_input={"kind": kind, **extra})
    back = {"broadcast_msg": adm("broadcast"), "broadcast_links": adm("broadcast", "links")}
    return panel(prompt, [[cb("Отмена", back.get(kind, adm("broadcast", "draft")))]])


async def draft_panel(ctx: Ctx, draft: dict[str, Any]) -> Rendered:
    audience = await ctx.uow.users.audience()
    rows: Rows = [
        [cb("🔗 Кнопки-ссылки", adm("broadcast", "links"))],
        [cb("🌐 Перевести автоматически", adm("broadcast", "auto"))],
        [cb("🌐 Текст на другом языке", adm("broadcast", "langs"))],
        [cb(f"🚀 Отправить всем ({len(audience)})", adm("broadcast", "confirm"), "success")],
        [cb("Отмена", adm("broadcast", "cancel"))],
    ]
    variants = " ".join(LANGS[code].split()[0] for code in draft["variants"])
    text = (
        "Сообщение выше — так его увидят клиенты. Настройте и отправьте.\n"
        f"{link_buttons.describe(draft.get('buttons', []))}\n"
        f"Свой текст есть для: {variants or 'никого — всем уйдёт это сообщение'}. "
        "Языкам без своего текста уйдёт английский вариант, если он есть, иначе основной."
    )
    screen = panel(text, rows)
    screen.fresh = True  # the panel goes below the draft, which is the admin's own message
    return screen


async def _confirm(_ctx: Ctx, draft: dict[str, Any], _data: AdmCb) -> Rendered:
    sure = [
        [cb("Да, отправить", adm("broadcast", "send"), "success")],
        [cb("Нет", adm("broadcast", "draft"))],
    ]
    return panel("Точно отправить рассылку? Отменить её после запуска нельзя.", sure)


async def _send(ctx: Ctx, draft: dict[str, Any], _data: AdmCb) -> Rendered:
    await _launch(ctx, draft)
    return panel(
        "Рассылка запущена. Пришлю отчёт, когда закончу.", [[cb("⬅️ К рассылке", adm("broadcast"))]]
    )


async def _cancel(ctx: Ctx, draft: dict[str, Any], data: AdmCb) -> Rendered:
    await ctx.put(broadcast=None)
    await _forget(ctx.bot, draft)
    return await menu_panel(ctx, AdmCb(section="broadcast"))


async def _langs(_ctx: Ctx, draft: dict[str, Any], _data: AdmCb) -> Rendered:
    done = draft["variants"]
    flags = [
        cb(f"{'✅ ' if code in done else ''}{name}", adm("broadcast", "variant", value=code))
        for code, name in LANGS.items()
        if code != BASE  # the main message is the Russian one
    ]
    rows = [flags[i : i + 2] for i in range(0, len(flags), 2)]
    rows.append([cb("⬅️ К рассылке", adm("broadcast", "draft"))])
    return panel("Для какого языка прислать свой вариант? ✅ — уже есть, новый заменит его.", rows)


async def _auto(ctx: Ctx, draft: dict[str, Any], _data: AdmCb) -> Rendered:
    """A variant in every language that has none yet: a copy of the message with the machine
    translation of its text or caption (the admin's own variants are not touched)."""
    text = draft.get("text", "")
    todo = [code for code in LANGS if code != BASE and code not in draft["variants"]]
    if not text.strip() or not todo or not ctx.config.auto_translate:
        raise Notice(
            "Переводить нечего: в сообщении нет текста, все языки заполнены или автоперевод выключен."
        )
    try:
        found = await translate_all(text, draft.get("entities"), config=ctx.config, langs=todo)
    except TranslateError as error:
        raise Notice("Переводчик сейчас недоступен, попробуйте позже.") from error
    variants = dict(draft["variants"])
    for code, translated in found.items():
        entities = load_entities(translated["entities"])
        if draft.get("media"):
            args = (draft["chat_id"], draft["chat_id"], draft["message_id"])
            sent = await ctx.bot.copy_message(
                *args, caption=translated["text"], caption_entities=entities
            )
        else:
            sent = await ctx.bot.send_message(
                draft["chat_id"], translated["text"], entities=entities
            )
        variants[code] = sent.message_id
        draft["variant_content"] = draft["variant_content"] | {
            code: _base_content(draft)
            | {"text": translated["text"], "entities": translated["entities"]}
        }
    draft["variants"] = variants
    await ctx.put(broadcast=draft)
    return await draft_panel(ctx, draft)


async def _variant(ctx: Ctx, _draft: dict[str, Any], data: AdmCb) -> Rendered:
    if data.value not in LANGS or data.value == BASE:
        raise Notice("Неизвестный язык.")
    prompt = f"Пришлите вариант рассылки для языка {LANGS[data.value]}: текст, фото или видео."
    return await _ask(ctx, "broadcast_variant", prompt, lang=data.value)


def _pick_cb(key: str) -> str:
    return adm("broadcast", "pick", value=key)


async def _links(ctx: Ctx, draft: dict[str, Any], _data: AdmCb) -> Rendered:
    """The list of ready buttons to pick from."""
    own, done = adm("broadcast", "own"), adm("broadcast", "draft")
    return picker(draft.get("buttons", []), ctx.config.webapp_url, _pick_cb, own, done)


async def _pick(ctx: Ctx, draft: dict[str, Any], data: AdmCb) -> Rendered:
    """A tap on a button of the list: it is added, or removed when it was chosen."""
    draft["buttons"] = link_buttons.toggle(draft.get("buttons", []), data.value)
    await ctx.put(broadcast=draft)
    return await _links(ctx, draft, data)


async def _own(ctx: Ctx, _draft: dict[str, Any], _data: AdmCb) -> Rendered:
    return await _ask(ctx, "broadcast_links", OWN_PROMPT)


DRAFT_ACTIONS = {
    "confirm": _confirm,
    "send": _send,
    "cancel": _cancel,
    "langs": _langs,
    "auto": _auto,
    "variant": _variant,
    "links": _links,
    "pick": _pick,
    "own": _own,
}
PROMPT_ACTIONS = {"new": ("broadcast_msg", ONE_OFF_HINT)}


async def menu_panel(ctx: Ctx, _data: AdmCb) -> Rendered:
    running = await ctx.uow.repeat.count_enabled()
    rows: Rows = [
        [cb("📨 Разовая рассылка", adm("broadcast", "new"), "primary")],
        [cb(f"🔁 Повторяющиеся ({running} включено)", adm("repeat"), "primary")],
        [cb("🔔 Автоуведомления", adm("notices"), "primary")],
    ]
    text = (
        "📣 Рассылка.\n\n"
        "📨 Разовая рассылка — одно сообщение всем сразу, один раз. "
        "Например: «Скидка до воскресенья».\n"
        "🔁 Повторяющиеся — сообщение, которое бот сам шлёт всем снова и снова: "
        "каждые несколько часов или в заданное время.\n"
        "🔔 Автоуведомления — сообщения, которые бот присылает сам: например, скидка тем, "
        "кто зашёл и ничего не купил."
    )
    return panel(text, rows)


@section("broadcast")
async def broadcast_section(ctx: Ctx, data: AdmCb) -> Rendered:
    if data.action == "list":
        return await menu_panel(ctx, data)
    if data.action in PROMPT_ACTIONS:
        return await _ask(ctx, *PROMPT_ACTIONS[data.action])
    draft = await _draft(ctx)
    handler = DRAFT_ACTIONS.get(data.action)
    return await handler(ctx, draft, data) if handler else await draft_panel(ctx, draft)


def _content(message: Message) -> dict[str, Any]:
    """What Discord people get of the admin's message: its text, or its photo with a caption."""
    photo = message.photo[-1].file_id if message.photo else None
    return {
        "kind": "photo" if photo else "text",
        "file_id": photo,
        "text": message.text or message.caption or "",
        "entities": dump_entities(message.entities or message.caption_entities),
    }


def _base_content(draft: dict[str, Any]) -> dict[str, Any]:
    return draft.get("content") or {
        "kind": "text",
        "file_id": None,
        "text": draft.get("text", ""),
        "entities": draft.get("entities", []),
    }


async def _forget(bot: Bot, draft: dict[str, Any]) -> None:
    """The draft is the admin's own messages: they go once the broadcast is sent or cancelled."""
    for message_id in [draft["message_id"], *draft["variants"].values()]:
        with suppress(TelegramAPIError):
            await bot.delete_message(draft["chat_id"], message_id)


async def _launch(ctx: Ctx, draft: dict[str, Any]) -> None:
    variants = draft["variants"]
    people = await ctx.uow.users.audience_langs()
    targets = [
        (user_id, message_for(lang, draft["message_id"], variants)) for user_id, lang in people
    ]
    telegram, _ = split_by_platform(targets)
    # The labels of ready buttons come in each person's language.
    buttons, webapp_url = draft.get("buttons", []), ctx.config.webapp_url
    by_language = link_buttons.per_language(buttons, webapp_url)
    langs = dict(people)
    base, contents = _base_content(draft), draft["variant_content"]
    discord_people = [(user_id, lang) for user_id, lang in people if is_discord(user_id)]
    screens = [
        (
            user_id,
            discord_screen(
                message_for(lang, base, contents), link_buttons.rows(buttons, webapp_url, lang)
            ),
        )
        for user_id, lang in discord_people
    ]
    await ctx.put(broadcast=None)
    task = asyncio.create_task(
        _run(ctx, draft, telegram, lambda uid: by_language(langs.get(uid)), screens)
    )
    _tasks.add(task)
    task.add_done_callback(_tasks.discard)


async def _run(
    ctx: Ctx,
    draft: dict[str, Any],
    targets: list[tuple[int, int]],
    markup: Callable[[int], InlineKeyboardMarkup | None],
    screens: list[tuple[int, Rendered | None]],
) -> None:
    report = await send_all(ctx.bot, targets, draft["chat_id"], markup)
    ready = [(user_id, screen) for user_id, screen in screens if screen is not None]
    empty = Report(failed=len(screens) - len(ready))
    report = merge(merge(report, await send_screens(ctx.bot, ready)), empty)
    if ctx.maker is not None:
        async with ctx.maker() as session:
            uow = Uow(session)
            await uow.users.mark_blocked(report.blocked)
            await uow.commit()
    await put_screen(
        ctx.bot, ctx.user_id, panel(report.text(), [[cb("⬅️ К рассылке", adm("broadcast"))]])
    )
    await _forget(ctx.bot, draft)


@on_input("broadcast_msg")
async def on_message(message: Message, ctx: Ctx, payload: dict[str, Any]) -> None:
    draft = {
        "chat_id": message.chat.id,
        "message_id": message.message_id,
        "buttons": [],
        "variants": {},
        "text": message.text or message.caption or "",
        "entities": dump_entities(message.entities or message.caption_entities),
        "media": message.text is None,
        "content": _content(message),
        "variant_content": {},
    }
    await finish_input(ctx)
    await ctx.put(broadcast=draft)
    await show(message, await draft_panel(ctx, draft), ctx.bot, keep_input=True)


@on_input("broadcast_variant")
async def on_variant(message: Message, ctx: Ctx, payload: dict[str, Any]) -> None:
    draft = await _draft(ctx)
    lang = str(payload["lang"])
    old = draft["variants"].get(lang)
    draft["variants"] = {**draft["variants"], lang: message.message_id}
    draft["variant_content"] = {**draft["variant_content"], lang: _content(message)}
    await finish_input(ctx)
    await ctx.put(broadcast=draft)
    if old is not None:  # a replaced variant is the admin's message too
        with suppress(TelegramAPIError):
            await ctx.bot.delete_message(draft["chat_id"], old)
    await show(message, await draft_panel(ctx, draft), ctx.bot, keep_input=True)


@on_input("broadcast_links")
async def on_links(message: Message, ctx: Ctx, payload: dict[str, Any]) -> None:
    """Own links are added to the buttons already chosen."""
    draft = await _draft(ctx)
    added = parse_own(message.text or "")
    draft["buttons"] = link_buttons.with_links(draft.get("buttons", []), added)
    await finish_input(ctx)
    await ctx.put(broadcast=draft)
    await show(message, await _links(ctx, draft, AdmCb(section="broadcast")), ctx.bot)
