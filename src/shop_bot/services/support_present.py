"""Plain, bounded support previews shared by the client and operator screens."""

from datetime import UTC, tzinfo

from shop_bot.db.models.support import SupportMessage, SupportThread
from shop_bot.services.i18n import t


def status(thread: SupportThread) -> str:
    if thread.closed:
        return t("Вопрос решён. Если нужна помощь, задайте новый вопрос.")
    if thread.waiting_since is not None:
        return t("Ожидает ответа поддержки")
    return t("Поддержка ответила")


def summary(row: SupportMessage, tz: tzinfo, size: int = 240) -> str:
    author = t("Вы") if row.direction == "in" else t("Поддержка")
    stamp = row.created_at.replace(tzinfo=UTC).astimezone(tz)
    text = row.text or t("Вложение: {kind}", kind=row.kind)
    text = text if len(text) <= size else text[: size - 1] + "…"
    return f"#{row.id} · {author} · {stamp:%d.%m.%Y %H:%M}\n{text}"
