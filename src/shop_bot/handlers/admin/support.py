"""Administrative support queue, history and explicit delivery decisions."""

from aiogram.exceptions import TelegramAPIError

from shop_bot.handlers.admin.common import panel, section
from shop_bot.handlers.admin.game_ask import ask
from shop_bot.handlers.admin.support_inputs import begin_reply, preview_panel
from shop_bot.handlers.admin.support_panels import (
    DELIVERY_LABELS,
    card_panel,
    get_thread,
    list_panel,
    require_access,
    support_cb,
)
from shop_bot.handlers.context import Ctx
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.services import support_admin
from shop_bot.services.entities import load_entities
from shop_bot.services.errors import Notice
from shop_bot.services.live_screen import SLOTS
from shop_bot.services.render import Rendered
from shop_bot.services.support_dispatch_media import send_payload


async def message_panel(ctx: Ctx, message_id: int) -> Rendered:
    await require_access(ctx)
    entry = await ctx.uow.support.get_message(message_id)
    if entry is None:
        raise Notice("Сообщение не найдено.")
    await get_thread(ctx, entry.thread_id)
    rows = []
    for attachment in await ctx.uow.support.attachments(entry.id):
        rows.append(
            [cb(f"📎 Вложение {attachment.position + 1}", support_cb("file", attachment.id))]
        )
    deliveries = await ctx.uow.support.outbox(entry.id)
    for delivery in deliveries:
        label = DELIVERY_LABELS.get(delivery.state, delivery.state)
        rows.append([cb(label, support_cb("delivery", delivery.id))])
    rows.append([cb("⬅️ К переписке", support_cb("card", entry.thread_id))])
    text = entry.text or f"[{entry.kind}]"
    screen = panel(text, rows)
    screen.entities = load_entities(entry.entities)
    return screen


async def delivery_panel(ctx: Ctx, outbox_id: int) -> Rendered:
    await require_access(ctx)
    delivery = await ctx.uow.support.get_outbox(outbox_id)
    if delivery is None:
        raise Notice("Задание отправки не найдено.")
    await get_thread(ctx, delivery.thread_id)
    state = delivery.state
    text = f"Доставка #{delivery.id}\n{DELIVERY_LABELS.get(state, state)}"
    if delivery.error:
        text += f"\nПричина: {delivery.error}"
    rows = []
    if state == "unknown":
        text += "\nСообщение могло дойти. Повтор может создать дубль."
        rows += [
            [cb("Повторить с риском дубля", support_cb("retryask", delivery.id))],
            [cb("Не повторять", support_cb("stopask", delivery.id))],
        ]
    elif state == "failed":
        rows.append([cb("Повторить отправку", support_cb("retry", delivery.id))])
    elif state in {"pending", "retry_wait"}:
        rows.append([cb("Отменить отправку", support_cb("stopask", delivery.id))])
    rows.append([cb("⬅️ К переписке", support_cb("card", delivery.thread_id))])
    return panel(text, rows)


async def close_panel(ctx: Ctx, thread_id: int, confirmed: bool) -> Rendered:
    await get_thread(ctx, thread_id)
    if not confirmed:
        return panel(
            "Закрыть вопрос? Неотвеченные сообщения будут отмечены решёнными, история сохранится.",
            [
                [cb("✅ Закрыть", support_cb("closed", thread_id))],
                [cb("Отмена", support_cb("card", thread_id))],
            ],
        )
    await support_admin.close(ctx.uow, ctx.config, thread_id, ctx.user_id, confirm=True)
    return await card_panel(ctx, thread_id)


async def delivery_action(ctx: Ctx, data: AdmCb) -> Rendered:
    if data.action in {"retryask", "stopask"}:
        action = "retryyes" if data.action == "retryask" else "stopyes"
        text = "Подтвердите действие. Результат предыдущей отправки может быть неизвестен."
        return panel(
            text,
            [
                [cb("Подтверждаю", support_cb(action, data.item_id))],
                [cb("Отмена", support_cb("delivery", data.item_id))],
            ],
        )
    if data.action in {"retry", "retryyes"}:
        await support_admin.retry(
            ctx.uow,
            ctx.config,
            data.item_id,
            ctx.user_id,
            confirm_unknown=data.action == "retryyes",
        )
    else:
        await support_admin.cancel(ctx.uow, ctx.config, data.item_id, ctx.user_id)
    return await delivery_panel(ctx, data.item_id)


async def reservation_action(ctx: Ctx, data: AdmCb) -> Rendered:
    thread_id = data.item_id
    if data.action == "takeoverask":
        return panel(
            "Забрать диалог? Предыдущий администратор не сможет отправить свой черновик.",
            [
                [cb("Забрать", support_cb("takeover", thread_id))],
                [cb("Отмена", support_cb("card", thread_id))],
            ],
        )
    if data.action in {"reply", "takeover"}:
        return await begin_reply(ctx, thread_id, data.action == "takeover")
    if data.action == "take":
        token = await support_admin.acquire(ctx.uow, ctx.config, thread_id, ctx.user_id)
        await ctx.put(support_thread_id=thread_id, support_lease_token=token)
    else:
        saved_thread = int(await ctx.get("support_thread_id", 0))
        token = str(await ctx.get("support_lease_token", "")) if saved_thread == thread_id else ""
        await support_admin.release(
            ctx.uow, ctx.config, thread_id, ctx.user_id, token, unassign=data.action == "release"
        )
        await ctx.put(support_lease_token="", support_thread_id=0)
    return await card_panel(ctx, thread_id)


async def show_file(ctx: Ctx, attachment_id: int) -> Rendered:
    await require_access(ctx)
    attachment = await ctx.uow.support.attachment(attachment_id)
    if attachment is None:
        raise Notice("Вложение не найдено.")
    entry = await ctx.uow.support.get_message(attachment.message_id)
    if entry is None:
        raise Notice("Сообщение не найдено.")
    await get_thread(ctx, entry.thread_id)
    await ctx.put(support_view_attachment=attachment_id)
    return await message_panel(ctx, entry.id)


async def read_action(ctx: Ctx, data: AdmCb) -> Rendered:
    action, item = data.action, data.item_id
    if action == "list":
        return await list_panel(ctx, data.value or "waiting", data.page)
    if action in {"card", "history"}:
        return await card_panel(ctx, item, data.page if action == "history" else 0)
    if action == "message":
        return await message_panel(ctx, item)
    if action == "file":
        return await show_file(ctx, item)
    return await delivery_panel(ctx, item)


async def draft_action(ctx: Ctx, data: AdmCb) -> Rendered:
    if data.action == "preview":
        await ctx.put(support_view_draft=data.item_id)
        return await preview_panel(ctx, data.item_id, review=True)
    draft = await ctx.uow.support.get_draft(data.item_id)
    if draft is None or draft.admin_id != ctx.user_id:
        raise Notice("Черновик не найден.")
    entry = await support_admin.confirm(
        ctx.uow, ctx.config, data.item_id, ctx.user_id, draft.lease_token
    )
    await ctx.uow.commit()
    return await message_panel(ctx, entry.id)


@section("support")
async def support_section(ctx: Ctx, data: AdmCb) -> Rendered:
    await require_access(ctx)
    action, item = data.action, data.item_id
    if action in {"list", "card", "history", "message", "file", "delivery"}:
        return await read_action(ctx, data)
    if action == "find":
        return await ask(
            ctx, "support_find", "Пришлите ID клиента, @тег или #номер диалога.", support_cb()
        )
    if action in {"reply", "take", "release", "cancel", "takeover", "takeoverask"}:
        return await reservation_action(ctx, data)
    if action in {"close", "closed"}:
        return await close_panel(ctx, item, action == "closed")
    if action == "reopen":
        await support_admin.reopen(ctx.uow, ctx.config, item, ctx.user_id)
        return await card_panel(ctx, item)
    if action in {"preview", "send"}:
        return await draft_action(ctx, data)
    if action in {"retry", "retryask", "retryyes", "stopask", "stopyes"}:
        return await delivery_action(ctx, data)
    raise Notice("Действие поддержки не найдено.")


async def after_show(ctx: Ctx) -> None:
    """Place temporary full-content previews after the navigation screen exists."""
    draft_id = int(await ctx.get("support_view_draft", 0))
    attachment_id = int(await ctx.get("support_view_attachment", 0))
    await ctx.put(support_view_draft=0, support_view_attachment=0)
    if draft_id:
        from shop_bot.handlers.admin.support_inputs import preview_content

        await preview_content(ctx, draft_id)
    if attachment_id:
        attachment = await ctx.uow.support.attachment(attachment_id)
        if attachment is None:
            return
        entry = await ctx.uow.support.get_message(attachment.message_id)
        if entry is None:
            return
        await get_thread(ctx, entry.thread_id)
        payload = {
            "type": attachment.kind,
            "file_id": attachment.file_id,
            "caption": attachment.caption,
            "caption_entities": attachment.entities,
        }
        try:
            messages = await send_payload(ctx.bot, ctx.user_id, payload)
        except TelegramAPIError:
            messages = [await ctx.bot.send_message(ctx.user_id, "Вложение недоступно.")]
        for message in messages:
            await SLOTS.add(ctx.user_id, message.message_id)
