"""Late Telegram album updates retain their original recipient after the send step ends."""

from aiogram import Router
from aiogram.types import Message

from shop_bot.db.models.support import SupportDraft
from shop_bot.handlers.admin.support_inputs import preview_content, preview_panel
from shop_bot.handlers.admin.support_panels import support_cb
from shop_bot.handlers.context import make_ctx
from shop_bot.handlers.ui import show
from shop_bot.keyboards.builder import cb, to_markup
from shop_bot.repos.uow import Uow
from shop_bot.services import support_admin
from shop_bot.services.errors import Notice


async def known_album(message: Message, uow: Uow) -> dict | bool:
    if message.chat.type != "private" or not message.media_group_id or not message.from_user:
        return False
    draft = await uow.support.confirmed_album_draft(message.from_user.id, message.media_group_id)
    return {"album_draft": draft} if draft is not None else False


async def on_album(message: Message, album_draft: SupportDraft, **data: object) -> None:
    ctx = make_ctx(message, data)
    try:
        draft = await support_admin.draft(
            ctx.uow,
            ctx.config,
            album_draft.thread_id,
            ctx.user_id,
            album_draft.lease_token,
            message,
        )
        await ctx.uow.commit()
    except Notice as notice:
        await ctx.bot.send_message(ctx.user_id, str(notice))
        return
    active = await ctx.get("admin_input") or {}
    if await ctx.state.get_state() and (
        active.get("kind") != "support_reply" or active.get("thread_id") != draft.thread_id
    ):
        await ctx.bot.send_message(
            ctx.user_id,
            "Дополнение к альбому сохранено. Подтвердите его отправку отдельно.",
            reply_markup=to_markup([[cb("Открыть предпросмотр", support_cb("preview", draft.id))]]),
        )
        return
    await show(message, await preview_panel(ctx, draft.id), ctx.bot, keep_input=True)
    await preview_content(ctx, draft.id)


def register(router: Router) -> None:
    router.message.register(on_album, known_album)
