"""Durable support conversations, drafts and independently delivered Telegram parts."""

from datetime import datetime
from typing import Any

from sqlalchemy import (
    JSON,
    BigInteger,
    Boolean,
    DateTime,
    ForeignKey,
    Index,
    String,
    Text,
    UniqueConstraint,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column

from shop_bot.db.base import Base


class SupportThread(Base):
    __tablename__ = "support_threads"
    __table_args__ = (Index("ix_support_threads_queue", "closed", "waiting_since"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), unique=True)
    closed: Mapped[bool] = mapped_column(Boolean, default=False, server_default="0")
    last_client_message_id: Mapped[int] = mapped_column(default=0, server_default="0")
    answered_message_id: Mapped[int] = mapped_column(default=0, server_default="0")
    closed_message_id: Mapped[int] = mapped_column(default=0, server_default="0")
    waiting_since: Mapped[datetime | None] = mapped_column(DateTime)
    assigned_admin_id: Mapped[int | None] = mapped_column(BigInteger)
    version: Mapped[int] = mapped_column(default=1, server_default="1")
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())


class SupportMessage(Base):
    __tablename__ = "support_messages"
    __table_args__ = (
        UniqueConstraint("source_bot_id", "source_chat_id", "source_message_id"),
        Index("ix_support_messages_history", "thread_id", "id"),
        Index("ix_support_messages_album", "thread_id", "media_group_id"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    thread_id: Mapped[int] = mapped_column(ForeignKey("support_threads.id"))
    direction: Mapped[str] = mapped_column(String(8))
    author_id: Mapped[int] = mapped_column(BigInteger)
    kind: Mapped[str] = mapped_column(String(24))
    text: Mapped[str] = mapped_column(Text, default="", server_default="")
    entities: Mapped[list[dict[str, Any]]] = mapped_column(JSON, default=list)
    visible: Mapped[bool] = mapped_column(Boolean, default=False, server_default="0")
    source_bot_id: Mapped[int | None] = mapped_column(BigInteger)
    source_chat_id: Mapped[int | None] = mapped_column(BigInteger)
    source_message_id: Mapped[int | None] = mapped_column(BigInteger)
    media_group_id: Mapped[str | None] = mapped_column(String(128))
    reply_to_client_message_id: Mapped[int] = mapped_column(default=0, server_default="0")
    version: Mapped[int] = mapped_column(default=1, server_default="1")
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())


class SupportAttachment(Base):
    __tablename__ = "support_attachments"
    __table_args__ = (
        UniqueConstraint("message_id", "source_message_id"),
        Index("ix_support_attachments_message", "message_id", "position"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    message_id: Mapped[int] = mapped_column(ForeignKey("support_messages.id"))
    position: Mapped[int] = mapped_column(default=0, server_default="0")
    source_message_id: Mapped[int | None] = mapped_column(BigInteger)
    kind: Mapped[str] = mapped_column(String(24))
    file_id: Mapped[str] = mapped_column(Text)
    file_unique_id: Mapped[str] = mapped_column(String(255), default="", server_default="")
    caption: Mapped[str] = mapped_column(Text, default="", server_default="")
    entities: Mapped[list[dict[str, Any]]] = mapped_column(JSON, default=list)
    payload: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)


class SupportOutbox(Base):
    __tablename__ = "support_outbox"
    __table_args__ = (
        Index("ix_support_outbox_due", "state", "next_attempt_at"),
        Index("ix_support_outbox_message", "message_id", "id"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    thread_id: Mapped[int] = mapped_column(ForeignKey("support_threads.id"))
    message_id: Mapped[int | None] = mapped_column(ForeignKey("support_messages.id"))
    kind: Mapped[str] = mapped_column(String(16))
    recipient_id: Mapped[int] = mapped_column(BigInteger)
    actor_id: Mapped[int | None] = mapped_column(BigInteger)
    operation_key: Mapped[str] = mapped_column(String(255), unique=True)
    payload: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)
    state: Mapped[str] = mapped_column(String(16), default="pending", server_default="pending")
    attempts: Mapped[int] = mapped_column(default=0, server_default="0")
    next_attempt_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())
    lease_token: Mapped[str | None] = mapped_column(String(128))
    lease_until: Mapped[datetime | None] = mapped_column(DateTime)
    error: Mapped[str] = mapped_column(Text, default="", server_default="")
    telegram_message_id: Mapped[int | None] = mapped_column(BigInteger)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())


class SupportTelegramRef(Base):
    __tablename__ = "support_telegram_refs"
    __table_args__ = (UniqueConstraint("bot_id", "chat_id", "telegram_message_id"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    bot_id: Mapped[int] = mapped_column(BigInteger)
    chat_id: Mapped[int] = mapped_column(BigInteger)
    telegram_message_id: Mapped[int] = mapped_column(BigInteger)
    thread_id: Mapped[int] = mapped_column(ForeignKey("support_threads.id"))
    message_id: Mapped[int | None] = mapped_column(ForeignKey("support_messages.id"))
    kind: Mapped[str] = mapped_column(String(24))


class SupportDraft(Base):
    __tablename__ = "support_drafts"

    id: Mapped[int] = mapped_column(primary_key=True)
    thread_id: Mapped[int] = mapped_column(ForeignKey("support_threads.id"), index=True)
    admin_id: Mapped[int] = mapped_column(BigInteger)
    lease_token: Mapped[str] = mapped_column(String(128))
    content: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)
    token: Mapped[str] = mapped_column(String(128), unique=True)
    seen_client_message_id: Mapped[int] = mapped_column(default=0, server_default="0")
    thread_version: Mapped[int] = mapped_column(default=1, server_default="1")
    expires_at: Mapped[datetime] = mapped_column(DateTime)
    message_id: Mapped[int | None] = mapped_column(ForeignKey("support_messages.id"))
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())


class SupportLease(Base):
    __tablename__ = "support_leases"

    thread_id: Mapped[int] = mapped_column(ForeignKey("support_threads.id"), primary_key=True)
    admin_id: Mapped[int] = mapped_column(BigInteger)
    token: Mapped[str] = mapped_column(String(128))
    expires_at: Mapped[datetime] = mapped_column(DateTime)


class SupportAdminRead(Base):
    __tablename__ = "support_admin_reads"

    thread_id: Mapped[int] = mapped_column(ForeignKey("support_threads.id"), primary_key=True)
    admin_id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    message_id: Mapped[int] = mapped_column(default=0, server_default="0")


class SupportEvent(Base):
    __tablename__ = "support_events"

    id: Mapped[int] = mapped_column(primary_key=True)
    thread_id: Mapped[int] = mapped_column(ForeignKey("support_threads.id"), index=True)
    actor_id: Mapped[int | None] = mapped_column(BigInteger)
    event: Mapped[str] = mapped_column(String(64))
    payload: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())
