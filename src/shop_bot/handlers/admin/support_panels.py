"""Read-only administrative support screens; actions live in support.py."""

from datetime import UTC, datetime

from shop_bot.db.models.support import SupportThread
from shop_bot.handlers.admin.common import adm, panel
from shop_bot.handlers.context import Ctx
from shop_bot.keyboards.builder import cb
from shop_bot.services import admins
from shop_bot.services.entities import utf16_len
from shop_bot.services.errors import Notice
from shop_bot.services.render import Rendered, Rows

FILTERS = (
    ("Ждут ответа", "waiting"),
    ("Отвечено", "answered"),
    ("Закрыто", "closed"),
    ("Все", "all"),
)
DELIVERY_LABELS = {
    "pending": "В очереди",
    "sending": "Отправляется",
    "sent": "Отправлено в Telegram",
    "retry_wait": "Ожидает повтора",
    "failed": "Не доставлено",
    "unknown": "Результат неизвестен",
    "cancelled": "Отправка отменена",
}


def support_cb(action: str = "list", item_id: int = 0, page: int = 1, value: str = "") -> str:
    return adm("support", action, item_id, page, value)


async def require_access(ctx: Ctx) -> None:
    if not await admins.is_admin(ctx.uow, ctx.config, ctx.user_id):
        raise Notice("Доступ к поддержке закрыт.")


async def get_thread(ctx: Ctx, thread_id: int) -> SupportThread:
    await require_access(ctx)
    thread = await ctx.uow.support.get_thread(thread_id)
    if thread is None:
        raise Notice("Переписка не найдена.")
    return thread


def clip(text: str, size: int = 180) -> str:
    if utf16_len(text) <= size:
        return text
    used = 0
    for index, character in enumerate(text):
        used += utf16_len(character)
        if used > size - 1:
            return text[:index] + "…"
    return text


def stamp(ctx: Ctx, value: datetime) -> str:
    return value.replace(tzinfo=UTC).astimezone(ctx.config.tz).strftime("%d.%m.%Y %H:%M")


async def health_text(ctx: Ctx) -> str:
    health = await ctx.uow.support.health()
    queued = health["pending"] + health["retry_wait"]
    text = (
        f"Доставка: в очереди {queued} · отправляется {health['sending']}"
        f"\nНе доставлено {health['failed']} · результат неизвестен {health['unknown']}"
    )
    if health["oldest_pending_at"]:
        age = datetime.now(UTC).replace(tzinfo=None) - health["oldest_pending_at"]
        text += (
            f"\nСтарейшее задание: {stamp(ctx, health['oldest_pending_at'])}"
            f" · ожидает {max(0, int(age.total_seconds())) // 60} мин"
        )
    if health["failed_notifications"]:
        text += (
            f"\n⚠️ Ошибок уведомлений администраторам: {health['failed_notifications']}."
            " Обращения сохранены в очереди."
        )
    if health["all_notifications_failed_threads"]:
        text += (
            f"\n⚠️ Диалогов без доставленного уведомления: "
            f"{health['all_notifications_failed_threads']}. Проверьте очередь обращений."
        )
    return text


async def list_panel(ctx: Ctx, status: str = "waiting", page: int = 1) -> Rendered:
    await require_access(ctx)
    status = status if status in dict(FILTERS).values() else "waiting"
    page = max(page, 1)
    threads = await ctx.uow.support.list_threads(status=status, limit=11, offset=(page - 1) * 10)
    rows: Rows = [
        [cb(label, support_cb(value=value)) for label, value in FILTERS[:2]],
        [cb(label, support_cb(value=value)) for label, value in FILTERS[2:]],
    ]
    rows.append([cb("🔎 Найти переписку", support_cb("find"))])
    previews = []
    for thread in threads[:10]:
        user = await ctx.uow.users.get(thread.user_id)
        name = (user.first_name or str(user.id)) if user else str(thread.user_id)
        tag = f" @{user.username}" if user and user.username else ""
        latest = await ctx.uow.support.history(thread.id, limit=1)
        preview = clip(latest[0].text or f"[{latest[0].kind}]", 80) if latest else "Пусто"
        owner = str(thread.assigned_admin_id) if thread.assigned_admin_id else "—"
        previews.append(
            f"#{thread.id} · {stamp(ctx, thread.updated_at)} · оператор {owner}\n{preview}"
        )
        rows.append([cb(clip(f"#{thread.id} · {name}{tag}", 60), support_cb("card", thread.id))])
    pages = []
    if page > 1:
        pages.append(cb("◀️", support_cb(page=page - 1, value=status)))
    pages.append(cb(f"Страница {page}", support_cb(page=page, value=status)))
    if len(threads) > 10:
        pages.append(cb("▶️", support_cb(page=page + 1, value=status)))
    rows.extend(
        [
            pages,
            [cb("🔄 Обновить", support_cb(page=page, value=status))],
            [cb("🏠 Админка", adm("menu"))],
        ]
    )
    title = next(label for label, value in FILTERS if value == status)
    text = f"💬 Поддержка · {title}\nЖдут ответа: {await ctx.uow.support.count_waiting()}"
    text += "\n\n" + await health_text(ctx)
    if previews:
        text += "\n\n" + "\n\n".join(previews)
    if not threads:
        text += "\n\nДиалогов пока нет."
    return panel(text, rows)


async def history_rows(ctx: Ctx, thread_id: int, before: int = 0) -> tuple[str, Rows]:
    messages = await ctx.uow.support.history(thread_id, before=before, limit=11)
    page = messages[:10]
    if page:
        await ctx.uow.support.mark_read(thread_id, ctx.user_id, max(entry.id for entry in page))
    blocks, rows = [], []
    for entry in reversed(page):
        author = "Клиент" if entry.direction == "in" else "Поддержка"
        text = entry.text or f"[{entry.kind}]"
        deliveries = await ctx.uow.support.outbox(entry.id) if entry.direction == "out" else []
        delivery = " · ".join(
            sorted({DELIVERY_LABELS.get(job.state, job.state) for job in deliveries})
        )
        blocks.append(
            f"{author} · #{entry.id} · {stamp(ctx, entry.created_at)}\n{clip(text)}"
            + (f"\n{delivery}" if delivery else "")
        )
        rows.append([cb(f"Сообщение #{entry.id} · полностью", support_cb("message", entry.id))])
    if len(messages) > 10:
        rows.append([cb("📜 Ранее", support_cb("history", thread_id, page[-1].id))])
    if before:
        rows.append([cb("К последним", support_cb("history", thread_id))])
    return "\n\n".join(blocks) or "Переписка пока пуста.", rows


async def card_panel(ctx: Ctx, thread_id: int, before: int = 0) -> Rendered:
    thread = await get_thread(ctx, thread_id)
    user = await ctx.uow.users.get(thread.user_id)
    name = (user.first_name or str(user.id)) if user else str(thread.user_id)
    tag = f" · @{user.username}" if user and user.username else ""
    history, rows = await history_rows(ctx, thread_id, before)
    owner = str(thread.assigned_admin_id) if thread.assigned_admin_id else "не назначен"
    status = "Закрыто" if thread.closed else "Ждёт ответа" if thread.waiting_since else "Отвечено"
    text = f"💬 Диалог #{thread.id}\n{name}{tag} · ID {thread.user_id}\n{status}\nОтветственный: {owner}\n\n{history}"
    lease = await ctx.uow.support.lease(thread_id)
    if lease:
        text += f"\n\nРезерв: {lease.admin_id} до {stamp(ctx, lease.expires_at)}"
        if lease.admin_id != ctx.user_id:
            rows.append([cb("Забрать диалог", support_cb("takeoverask", thread_id))])
    rows += [
        [cb("✍️ Ответить", support_cb("reply", thread.id))],
        [
            cb("Взять в работу", support_cb("take", thread.id)),
            cb("Освободить", support_cb("release", thread.id)),
        ],
        [
            cb(
                "Возобновить" if thread.closed else "Закрыть вопрос",
                support_cb("reopen" if thread.closed else "close", thread.id),
            )
        ],
        [cb("👤 Карточка пользователя", adm("users", "card", thread.user_id))],
        [cb("🔄 Обновить", support_cb("card", thread.id)), cb("⬅️ К списку", support_cb())],
    ]
    return panel(text, rows)
