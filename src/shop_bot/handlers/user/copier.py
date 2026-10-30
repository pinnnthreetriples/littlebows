from __future__ import annotations

import html
from typing import Any

from aiogram import F, Router
from aiogram.fsm.context import FSMContext
from aiogram.types import CallbackQuery, Message
from aiogram.utils.formatting import Bold, Code, Italic, Text

from shop_bot.handlers.context import Ctx, view
from shop_bot.handlers.ui import event_bot, reply_hint, show
from shop_bot.handlers.user.copier_filter import (
    CopierWizard,
    filter_prompt_screen,
    html_screen,
    refresh_confirmation,
    register_copier_filter,
    show_confirmation,
)
from shop_bot.handlers.user.copier_start import on_confirm_start
from shop_bot.handlers.user.copier_status import channel_copier_view
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import SysCb
from shop_bot.services.copier import (
    POOL,
    QUEUE,
    SAFETY_PRESETS,
    AccessError,
    check_source,
    parse_peer,
    preflight,
)
from shop_bot.services.copier.billing import quote, refund
from shop_bot.services.errors import Notice
from shop_bot.services.pricing import usd
from shop_bot.services.render import Rendered, Rows


def extract_peer_from_msg(message: Message) -> str:
    if chat := getattr(message.forward_origin, "chat", None):
        if ch_id := getattr(chat, "id", None):
            return str(ch_id)
    if message.forward_from_chat and getattr(message.forward_from_chat, "id", None):
        return str(message.forward_from_chat.id)
    return (message.text or "").strip()


@view("copier_new")
async def copier_new_view(ctx: Ctx) -> Rendered:
    if not ctx.config.copier_configured:
        raise Notice("Копирование каналов недоступно: сервер не настроен.")
    await ctx.state.set_state(CopierWizard.waiting_source)
    await ctx.state.set_data(
        {
            "limit": None,
            "media": "all",
            "preset": "safe",
            "clear_mode": "none",
            "clear_target": False,
            "filter_data": None,
        }
    )
    text, entities = Text(
        "📥 ",
        Bold("Шаг 1 из 2: Канал-источник (ОТКУДА копировать)"),
        "\n\n",
        "Отправьте ссылку или @username канала, ",
        Bold("откуда"),
        " нужно скопировать посты.\n",
        Italic("(Либо просто перешлите любой пост из канала-источника сюда)"),
        "\n\n",
        "ℹ️ ",
        Italic("Посты переносятся в хронологическом порядке (от старых к новым)."),
        "\n\n",
        Italic("Примеры:"),
        "\n",
        "• ",
        Code("@channel_source"),
        "\n",
        "• ",
        Code("https://t.me/channel_source"),
        "\n\n",
        Italic("(Ваш собственный канал, куда нужно скопировать, вы укажете на следующем шаге!)"),
    ).render()
    rows: Rows = [[cb("❌ Отмена", SysCb(name="channel_copier").pack())]]
    return Rendered(text=text, entities=entities, rows=rows)


STEP2_TEXT = (
    "📤 <b>Шаг 2 из 2: Ваш целевой канал (КУДА копировать)</b>\n\n"
    "Отправьте ссылку, @username, ID или инвайт-ссылку канала, <b>куда</b> нужно скопировать посты.\n"
    "<i>(Либо просто перешлите любой пост из вашего канала сюда)</i>\n\n"
    "<i>Примеры:</i>\n"
    "• <code>@my_channel</code>\n"
    "• <code>https://t.me/+6JILp7JrSwdjNzcy</code>\n"
    "• <code>-1001234567890</code>\n\n"
    "⚠️ <b>Важно:</b> вы должны быть администратором этого канала. Добавьте в канал администраторами "
    "нашего бота и аккаунт-копировщик (его имя покажем ниже) с правами «Публикация сообщений» "
    "и «Удаление сообщений» — тогда сохранятся премиум-эмодзи."
)


def target_prompt_screen() -> Rendered:
    return html_screen(STEP2_TEXT, [[cb("❌ Отмена", SysCb(name="channel_copier").pack())]])


async def on_source_input(message: Message, state: FSMContext, **data: Any) -> None:
    text = extract_peer_from_msg(message)
    try:
        parse_peer(text)
    except Exception as exc:
        await reply_hint(
            message,
            f"❌ Неверный формат канала: {html.escape(str(exc))}\n\n"
            "Пожалуйста, отправьте ссылку на канал-источник вида <code>https://t.me/channel</code> или <code>@channel</code> (или перешлите пост из него).",
            parse_mode="HTML",
        )
        return
    try:
        await check_source(data["config"], text)
    except AccessError as exc:
        await reply_hint(
            message,
            f"❌ {html.escape(str(exc))}\n\nОтправьте канал-источник снова, либо нажмите «Отмена».",
            parse_mode="HTML",
        )
        return

    await state.update_data(source=text)
    await state.set_state(CopierWizard.waiting_target)
    await show(message, target_prompt_screen(), event_bot(message))


async def on_target_input(message: Message, state: FSMContext, **data: Any) -> None:
    text = extract_peer_from_msg(message)
    try:
        parse_peer(text)
    except Exception as exc:
        await reply_hint(
            message,
            f"❌ Неверный формат канала: {html.escape(str(exc))}\n\n"
            "Пожалуйста, отправьте ссылку вида <code>https://t.me/my_channel</code>, инвайт-ссылку или ID (либо перешлите пост).",
            parse_mode="HTML",
        )
        return

    d = await state.get_data()
    clear_mode = d.get("clear_mode", "none")
    config = data["config"]
    try:
        writer = await preflight(
            event_bot(message),
            config,
            message.from_user.id if message.from_user else 0,
            text,
            need_delete=clear_mode != "none",
        )
    except AccessError as exc:
        await reply_hint(
            message,
            f"❌ {html.escape(str(exc))}\n\nИсправьте это и отправьте канал снова, либо нажмите «Отмена».",
            parse_mode="HTML",
        )
        return

    account = POOL.known_account(config) or (
        writer.label.lstrip("@") if writer.kind == "user" else None
    )
    await state.update_data(target=text, writer_kind=writer.kind, account=account)
    await state.set_state(CopierWizard.confirm)
    await show_confirmation(
        message,
        d.get("source", ""),
        text,
        d.get("limit"),
        d.get("media", "all"),
        d.get("preset", "safe"),
        clear_mode=clear_mode,
        filter_data=d.get("filter_data"),
        writer_kind=writer.kind,
        account=account,
        bill=await quote(data["uow"], config, message.from_user.id if message.from_user else 0),
    )


async def on_toggle_limit(query: CallbackQuery, state: FSMContext, **extra: Any) -> None:
    data = await state.get_data()
    limits = [None, 50, 100, 500]
    idx = (limits.index(data.get("limit")) + 1) % len(limits) if data.get("limit") in limits else 0
    await refresh_confirmation(query, state, extra, limit=limits[idx])


async def on_toggle_media(query: CallbackQuery, state: FSMContext, **extra: Any) -> None:
    data = await state.get_data()
    medias = ["all", "photo", "text"]
    idx = (medias.index(data.get("media", "all")) + 1) % len(medias)
    await refresh_confirmation(query, state, extra, media=medias[idx])


async def on_toggle_clear(query: CallbackQuery, state: FSMContext, **extra: Any) -> None:
    data = await state.get_data()
    cur_mode = data.get("clear_mode")
    if not cur_mode:
        cur_mode = "all" if data.get("clear_target") else "none"

    if cur_mode == "none":
        await state.update_data(clear_mode="all", clear_target=True)
        await refresh_confirmation(query, state, extra)
    elif cur_mode == "all":
        await state.set_state(CopierWizard.waiting_clear_filter)
        await state.update_data(clear_mode="selective", clear_target=True)
        await show(
            query, filter_prompt_screen(), event_bot(query), toast="Укажите фильтр для удаления"
        )
    else:
        await state.update_data(clear_mode="none", clear_target=False, filter_data=None)
        await refresh_confirmation(query, state, extra)


async def on_toggle_preset(query: CallbackQuery, state: FSMContext, **extra: Any) -> None:
    data = await state.get_data()
    presets = list(SAFETY_PRESETS.keys())
    cur = data.get("preset", "safe")
    idx = (presets.index(cur) + 1) % len(presets) if cur in presets else 0
    await refresh_confirmation(query, state, extra, preset=presets[idx])


@view("copier_stop")
async def copier_stop_view(ctx: Ctx) -> Rendered:
    task = await ctx.uow.copier.get(ctx.arg)
    # Only the owner of a task (or an admin) may stop it: the id comes from a button anyone can forge.
    if task is None or (task.user_id != ctx.user_id and ctx.user_id not in ctx.config.admin_ids):
        raise Notice("Задача не найдена.")
    if task.status not in ("pending", "running"):
        raise Notice("Эта задача уже завершена.")
    queued = task.status == "pending"
    QUEUE.cancel(task.id)
    await ctx.uow.copier.finish(task.id, status="cancelled", error_message="Отменено пользователем")
    back = await refund(ctx.uow, task.id) if queued else 0  # it never started: the price returns
    await ctx.uow.commit()
    screen = await channel_copier_view(ctx)
    screen.toast = "Копирование останавливается..."
    if queued:
        screen.toast = "Задача убрана из очереди." + (
            f" {usd(back)} возвращены на баланс." if back else ""
        )
    return screen


def register(router: Router) -> None:
    router.message.register(on_source_input, CopierWizard.waiting_source)
    router.message.register(on_target_input, CopierWizard.waiting_target)
    register_copier_filter(router)
    router.callback_query.register(on_toggle_limit, F.data == "copier_toggle_limit")
    router.callback_query.register(on_toggle_media, F.data == "copier_toggle_media")
    router.callback_query.register(on_toggle_clear, F.data == "copier_toggle_clear")
    router.callback_query.register(on_toggle_preset, F.data == "copier_toggle_preset")
    router.callback_query.register(on_confirm_start, F.data == "copier_confirm_start")
