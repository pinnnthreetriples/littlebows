"""Editable history screens and ownership-checked saved support content."""

from aiogram import F, Router
from aiogram.exceptions import TelegramAPIError
from aiogram.types import CallbackQuery

from shop_bot.db.models.support import SupportMessage
from shop_bot.handlers.context import Ctx, make_ctx, support_private, view
from shop_bot.handlers.ui import show
from shop_bot.keyboards.callbacks import SysCb
from shop_bot.services.errors import Notice
from shop_bot.services.i18n import t
from shop_bot.services.live_screen import SLOTS
from shop_bot.services.render import BtnSpec, Rendered, Rows
from shop_bot.services.screens import compose
from shop_bot.services.support_dispatch_media import send_payload
from shop_bot.services.support_present import status, summary


async def _leave_input(ctx: Ctx) -> None:
    if (await ctx.state.get_state() or "").startswith("SupportState:"):
        await ctx.state.set_state(None)


async def owned(ctx: Ctx, message_id: int) -> SupportMessage:
    row = await ctx.uow.support.get_message(message_id)
    thread = await ctx.uow.support.get_thread(row.thread_id) if row else None
    if row is None or thread is None or thread.user_id != ctx.user_id or not row.visible:
        raise Notice(t("Сообщение недоступно."))
    return row


def entries(messages: list[SupportMessage], ctx: Ctx) -> tuple[str, Rows]:
    chronological = list(reversed(messages))
    text = "\n\n".join(summary(row, ctx.config.tz) for row in chronological)
    rows = [
        [
            BtnSpec(
                t("Открыть сообщение #{id}", id=row.id),
                SysCb(name="support_entry", arg=row.id).pack(),
            )
        ]
        for row in chronological
    ]
    return text, rows


@view("support")
async def support_view(ctx: Ctx) -> Rendered:
    await _leave_input(ctx)
    thread = await ctx.uow.support.thread_for_user(ctx.user_id)
    messages = await ctx.uow.support.history(thread.id, limit=5, client=True) if thread else []
    text, rows = entries(messages, ctx)
    tail = "\n\n".join(part for part in (status(thread) if thread else "", text) if part)
    return await compose(
        ctx.uow,
        "support",
        tail=tail,
        slots={"support_entries": rows},
        admin=ctx.edit_mode,
        hide=frozenset() if messages else frozenset({"sys:support_history", "sys:support"}),
    )


@view("support_history", "support_older")
async def history_view(ctx: Ctx) -> Rendered:
    await _leave_input(ctx)
    thread = await ctx.uow.support.thread_for_user(ctx.user_id)
    messages = (
        await ctx.uow.support.history(
            thread.id,
            before=ctx.arg,
            limit=11,
            client=True,
        )
        if thread
        else []
    )
    shown = messages[:10]
    text, rows = entries(shown, ctx)
    pages: Rows = []
    if len(messages) > 10:
        pages.append(
            [
                BtnSpec(
                    t("Предыдущие сообщения"), SysCb(name="support_older", arg=shown[-1].id).pack()
                )
            ]
        )
    if ctx.arg:
        pages.append([BtnSpec(t("К последним"), SysCb(name="support_history").pack())])
    return await compose(
        ctx.uow,
        "support_history",
        tail=text,
        slots={"support_entries": rows, "support_pages": pages},
        admin=ctx.edit_mode,
    )


@view("support_entry")
async def entry_view(ctx: Ctx) -> Rendered:
    if ctx.edit_mode and not ctx.arg:
        return await compose(ctx.uow, "support_entry", admin=True)
    row = await owned(ctx, ctx.arg)
    await _leave_input(ctx)
    rows: Rows = []
    if row.text:
        rows.append(
            [BtnSpec(t("Открыть полный текст"), SysCb(name="support_text", arg=row.id).pack())]
        )
    for item in await ctx.uow.support.attachments(row.id, client=True):
        rows.append(
            [
                BtnSpec(
                    t("Открыть вложение #{id}", id=item.position + 1),
                    SysCb(name="support_file", arg=item.id).pack(),
                )
            ]
        )
    return await compose(
        ctx.uow,
        "support_entry",
        tail=summary(row, ctx.config.tz, 500),
        slots={"support_content": rows},
        admin=ctx.edit_mode,
    )


async def _payload(ctx: Ctx, callback: SysCb) -> dict:
    if callback.name == "support_text":
        row = await owned(ctx, callback.arg)
        if not row.text:
            raise Notice(t("Сообщение недоступно."))
        return {"type": "text", "text": row.text, "entities": row.entities}
    item = await ctx.uow.support.attachment(callback.arg)
    if item is None:
        raise Notice(t("Вложение недоступно."))
    await owned(ctx, item.message_id)
    visible = await ctx.uow.support.attachments(item.message_id, client=True)
    if not any(attachment.id == item.id for attachment in visible):
        raise Notice(t("Вложение недоступно."))
    return {
        "type": item.kind,
        "file_id": item.file_id,
        "caption": item.caption,
        "caption_entities": item.entities,
    }


async def on_content(query: CallbackQuery, callback_data: SysCb, **data: object) -> None:
    if not await support_private(query):
        return
    ctx = make_ctx(query, data)
    try:
        payload = await _payload(ctx, callback_data)
    except Notice as notice:
        await query.answer(str(notice), show_alert=True)
        return
    await _leave_input(ctx)
    await show(query, await compose(ctx.uow, "support_entry"), ctx.bot)
    try:
        sent = await send_payload(ctx.bot, ctx.user_id, payload)
    except TelegramAPIError:
        screen = await compose(ctx.uow, "support_entry", tail=t("Вложение недоступно."))
        await show(query, screen, ctx.bot)
        return
    for message in sent:
        await SLOTS.add(ctx.user_id, message.message_id)


def register(router: Router) -> None:
    router.callback_query.register(
        on_content,
        SysCb.filter(
            (F.name == "support_file") | (F.name == "support_text"),
        ),
    )
