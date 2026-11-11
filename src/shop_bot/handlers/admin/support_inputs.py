"""Support replies are durable drafts, never direct copies to a customer."""

from aiogram.exceptions import TelegramAPIError
from aiogram.types import Message

from shop_bot.handlers.admin.common import on_input, panel
from shop_bot.handlers.admin.game_ask import ask
from shop_bot.handlers.admin.support_panels import (
    card_panel,
    get_thread,
    history_rows,
    require_access,
    support_cb,
)
from shop_bot.handlers.context import Ctx
from shop_bot.handlers.ui import show
from shop_bot.keyboards.builder import cb
from shop_bot.services import support_admin
from shop_bot.services.errors import Notice
from shop_bot.services.live_screen import SLOTS
from shop_bot.services.render import Rendered
from shop_bot.services.support_dispatch_media import send_payload


async def recipient_label(ctx: Ctx, user_id: int) -> str:
    user = await ctx.uow.users.get(user_id)
    name = (user.first_name or "Клиент").replace("\n", " ")[:64] if user else "Клиент"
    tag = f" · @{user.username}" if user and user.username else ""
    return f"{name}{tag} · ID {user_id}"


async def begin_reply(ctx: Ctx, thread_id: int, takeover: bool = False) -> Rendered:
    thread = await get_thread(ctx, thread_id)
    token = await support_admin.acquire(
        ctx.uow, ctx.config, thread_id, ctx.user_id, takeover=takeover
    )
    await ctx.put(support_thread_id=thread_id, support_lease_token=token)
    history, _ = await history_rows(ctx, thread_id)
    recipient = await recipient_label(ctx, thread.user_id)
    return await ask(
        ctx,
        "support_reply",
        f"✍️ Ответ: {recipient} · диалог #{thread_id}\n"
        "Пришлите сообщение или альбом. Перед отправкой будет предпросмотр.\n\n" + history,
        support_cb("cancel", thread_id),
        thread_id=thread_id,
        token=token,
    )


async def preview_panel(ctx: Ctx, draft_id: int, *, review: bool = False) -> Rendered:
    await require_access(ctx)
    token = str(await ctx.get("support_lease_token", ""))
    if review:
        draft = await support_admin.review(ctx.uow, ctx.config, draft_id, ctx.user_id, token)
    else:
        draft = await ctx.uow.support.get_draft(draft_id)
    if draft is None or draft.admin_id != ctx.user_id:
        raise Notice("Черновик не найден.")
    thread = await get_thread(ctx, draft.thread_id)
    recipient = await recipient_label(ctx, thread.user_id)
    text = f"Предпросмотр ответа · диалог #{thread.id}\nПолучатель: {recipient}\n"
    history, _ = await history_rows(ctx, thread.id)
    text += "Проверьте сообщение ниже и нажмите «Отправить».\n\n" + history
    rows = [
        [cb("✅ Отправить", support_cb("send", draft.id))],
        [cb("🔄 Обновить предпросмотр", support_cb("preview", draft.id))],
        [
            cb("✏️ Изменить", support_cb("reply", thread.id)),
            cb("Отмена", support_cb("cancel", thread.id)),
        ],
    ]
    return panel(text, rows)


async def preview_content(ctx: Ctx, draft_id: int) -> None:
    await require_access(ctx)
    draft = await ctx.uow.support.get_draft(draft_id)
    if draft is None or draft.admin_id != ctx.user_id:
        raise Notice("Черновик не найден.")
    try:
        messages = await send_payload(ctx.bot, ctx.user_id, draft.content)
    except TelegramAPIError as error:
        raise Notice(
            "Telegram не показал вложение. Измените сообщение или попробуйте ещё раз."
        ) from error
    for message in messages:
        await SLOTS.add(ctx.user_id, message.message_id)


@on_input("support_reply")
async def on_reply(message: Message, ctx: Ctx, payload: dict) -> None:
    await require_access(ctx)
    thread_id, token = int(payload["thread_id"]), str(payload["token"])
    draft = await support_admin.draft(ctx.uow, ctx.config, thread_id, ctx.user_id, token, message)
    await ctx.uow.commit()
    await show(message, await preview_panel(ctx, draft.id), ctx.bot, keep_input=True)
    await preview_content(ctx, draft.id)


@on_input("support_find")
async def on_find(message: Message, ctx: Ctx, payload: dict) -> None:
    await require_access(ctx)
    query = (message.text or "").strip()
    numeric = query.removeprefix("#")
    if numeric.isdigit() and (
        not numeric.isascii() or len(numeric) > 19 or not 0 < int(numeric) < 2**63
    ):
        raise Notice("Некорректный номер. Пришлите ID клиента, @тег или #номер диалога.")
    if query.startswith("#") and query[1:].isdigit():
        thread = await ctx.uow.support.get_thread(int(query[1:]))
    else:
        user = await ctx.uow.users.find(query)
        thread = await ctx.uow.support.thread_for_user(user.id) if user else None
    if thread is None:
        raise Notice("Переписка не найдена. Пришлите ID клиента, @тег или #номер диалога.")
    await ctx.state.set_state(None)
    await show(message, await card_panel(ctx, thread.id), ctx.bot)
