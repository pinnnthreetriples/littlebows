"""Durable support conversations, drafts and delivery outbox.

Revision ID: s1supportcore
Revises: e8c3b5a1d742
"""

from alembic import op
import sqlalchemy as sa

revision = "s1supportcore"
down_revision = "e8c3b5a1d742"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "support_threads",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("user_id", sa.BigInteger(), nullable=False),
        sa.Column("closed", sa.Boolean(), server_default="0", nullable=False),
        sa.Column("last_client_message_id", sa.Integer(), server_default="0", nullable=False),
        sa.Column("answered_message_id", sa.Integer(), server_default="0", nullable=False),
        sa.Column("closed_message_id", sa.Integer(), server_default="0", nullable=False),
        sa.Column("waiting_since", sa.DateTime(), nullable=True),
        sa.Column("assigned_admin_id", sa.BigInteger(), nullable=True),
        sa.Column("version", sa.Integer(), server_default="1", nullable=False),
        sa.Column(
            "created_at", sa.DateTime(), server_default=sa.text("CURRENT_TIMESTAMP"), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(), server_default=sa.text("CURRENT_TIMESTAMP"), nullable=False
        ),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["users.id"],
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("user_id"),
    )
    op.create_index(
        "ix_support_threads_queue", "support_threads", ["closed", "waiting_since"], unique=False
    )
    op.create_table(
        "support_admin_reads",
        sa.Column("thread_id", sa.Integer(), nullable=False),
        sa.Column("admin_id", sa.BigInteger(), nullable=False),
        sa.Column("message_id", sa.Integer(), server_default="0", nullable=False),
        sa.ForeignKeyConstraint(
            ["thread_id"],
            ["support_threads.id"],
        ),
        sa.PrimaryKeyConstraint("thread_id", "admin_id"),
    )
    op.create_table(
        "support_events",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("thread_id", sa.Integer(), nullable=False),
        sa.Column("actor_id", sa.BigInteger(), nullable=True),
        sa.Column("event", sa.String(length=64), nullable=False),
        sa.Column("payload", sa.JSON(), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(), server_default=sa.text("CURRENT_TIMESTAMP"), nullable=False
        ),
        sa.ForeignKeyConstraint(
            ["thread_id"],
            ["support_threads.id"],
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        op.f("ix_support_events_thread_id"), "support_events", ["thread_id"], unique=False
    )
    op.create_table(
        "support_leases",
        sa.Column("thread_id", sa.Integer(), nullable=False),
        sa.Column("admin_id", sa.BigInteger(), nullable=False),
        sa.Column("token", sa.String(length=128), nullable=False),
        sa.Column("expires_at", sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(
            ["thread_id"],
            ["support_threads.id"],
        ),
        sa.PrimaryKeyConstraint("thread_id"),
    )
    op.create_table(
        "support_messages",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("thread_id", sa.Integer(), nullable=False),
        sa.Column("direction", sa.String(length=8), nullable=False),
        sa.Column("author_id", sa.BigInteger(), nullable=False),
        sa.Column("kind", sa.String(length=24), nullable=False),
        sa.Column("text", sa.Text(), server_default="", nullable=False),
        sa.Column("entities", sa.JSON(), nullable=False),
        sa.Column("visible", sa.Boolean(), server_default="0", nullable=False),
        sa.Column("source_bot_id", sa.BigInteger(), nullable=True),
        sa.Column("source_chat_id", sa.BigInteger(), nullable=True),
        sa.Column("source_message_id", sa.BigInteger(), nullable=True),
        sa.Column("media_group_id", sa.String(length=128), nullable=True),
        sa.Column("reply_to_client_message_id", sa.Integer(), server_default="0", nullable=False),
        sa.Column("version", sa.Integer(), server_default="1", nullable=False),
        sa.Column(
            "created_at", sa.DateTime(), server_default=sa.text("CURRENT_TIMESTAMP"), nullable=False
        ),
        sa.ForeignKeyConstraint(
            ["thread_id"],
            ["support_threads.id"],
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("source_bot_id", "source_chat_id", "source_message_id"),
    )
    op.create_index(
        "ix_support_messages_album",
        "support_messages",
        ["thread_id", "media_group_id"],
        unique=False,
    )
    op.create_index(
        "ix_support_messages_history", "support_messages", ["thread_id", "id"], unique=False
    )
    op.create_table(
        "support_attachments",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("message_id", sa.Integer(), nullable=False),
        sa.Column("position", sa.Integer(), server_default="0", nullable=False),
        sa.Column("source_message_id", sa.BigInteger(), nullable=True),
        sa.Column("kind", sa.String(length=24), nullable=False),
        sa.Column("file_id", sa.Text(), nullable=False),
        sa.Column("file_unique_id", sa.String(length=255), server_default="", nullable=False),
        sa.Column("caption", sa.Text(), server_default="", nullable=False),
        sa.Column("entities", sa.JSON(), nullable=False),
        sa.Column("payload", sa.JSON(), nullable=False),
        sa.ForeignKeyConstraint(
            ["message_id"],
            ["support_messages.id"],
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("message_id", "source_message_id"),
    )
    op.create_index(
        "ix_support_attachments_message",
        "support_attachments",
        ["message_id", "position"],
        unique=False,
    )
    op.create_table(
        "support_drafts",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("thread_id", sa.Integer(), nullable=False),
        sa.Column("admin_id", sa.BigInteger(), nullable=False),
        sa.Column("lease_token", sa.String(length=128), nullable=False),
        sa.Column("content", sa.JSON(), nullable=False),
        sa.Column("token", sa.String(length=128), nullable=False),
        sa.Column("seen_client_message_id", sa.Integer(), server_default="0", nullable=False),
        sa.Column("thread_version", sa.Integer(), server_default="1", nullable=False),
        sa.Column("expires_at", sa.DateTime(), nullable=False),
        sa.Column("message_id", sa.Integer(), nullable=True),
        sa.Column(
            "created_at", sa.DateTime(), server_default=sa.text("CURRENT_TIMESTAMP"), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(), server_default=sa.text("CURRENT_TIMESTAMP"), nullable=False
        ),
        sa.ForeignKeyConstraint(
            ["message_id"],
            ["support_messages.id"],
        ),
        sa.ForeignKeyConstraint(
            ["thread_id"],
            ["support_threads.id"],
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("token"),
    )
    op.create_index(
        op.f("ix_support_drafts_thread_id"), "support_drafts", ["thread_id"], unique=False
    )
    op.create_table(
        "support_outbox",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("thread_id", sa.Integer(), nullable=False),
        sa.Column("message_id", sa.Integer(), nullable=True),
        sa.Column("kind", sa.String(length=16), nullable=False),
        sa.Column("recipient_id", sa.BigInteger(), nullable=False),
        sa.Column("actor_id", sa.BigInteger(), nullable=True),
        sa.Column("operation_key", sa.String(length=255), nullable=False),
        sa.Column("payload", sa.JSON(), nullable=False),
        sa.Column("state", sa.String(length=16), server_default="pending", nullable=False),
        sa.Column("attempts", sa.Integer(), server_default="0", nullable=False),
        sa.Column(
            "next_attempt_at",
            sa.DateTime(),
            server_default=sa.text("CURRENT_TIMESTAMP"),
            nullable=False,
        ),
        sa.Column("lease_token", sa.String(length=128), nullable=True),
        sa.Column("lease_until", sa.DateTime(), nullable=True),
        sa.Column("error", sa.Text(), server_default="", nullable=False),
        sa.Column("telegram_message_id", sa.BigInteger(), nullable=True),
        sa.Column(
            "created_at", sa.DateTime(), server_default=sa.text("CURRENT_TIMESTAMP"), nullable=False
        ),
        sa.ForeignKeyConstraint(
            ["message_id"],
            ["support_messages.id"],
        ),
        sa.ForeignKeyConstraint(
            ["thread_id"],
            ["support_threads.id"],
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("operation_key"),
    )
    op.create_index(
        "ix_support_outbox_due", "support_outbox", ["state", "next_attempt_at"], unique=False
    )
    op.create_index(
        "ix_support_outbox_message", "support_outbox", ["message_id", "id"], unique=False
    )
    op.create_table(
        "support_telegram_refs",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("bot_id", sa.BigInteger(), nullable=False),
        sa.Column("chat_id", sa.BigInteger(), nullable=False),
        sa.Column("telegram_message_id", sa.BigInteger(), nullable=False),
        sa.Column("thread_id", sa.Integer(), nullable=False),
        sa.Column("message_id", sa.Integer(), nullable=True),
        sa.Column("kind", sa.String(length=24), nullable=False),
        sa.ForeignKeyConstraint(
            ["message_id"],
            ["support_messages.id"],
        ),
        sa.ForeignKeyConstraint(
            ["thread_id"],
            ["support_threads.id"],
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("bot_id", "chat_id", "telegram_message_id"),
    )


def downgrade() -> None:
    op.drop_table("support_telegram_refs")
    op.drop_index("ix_support_outbox_message", table_name="support_outbox")
    op.drop_index("ix_support_outbox_due", table_name="support_outbox")
    op.drop_table("support_outbox")
    op.drop_index(op.f("ix_support_drafts_thread_id"), table_name="support_drafts")
    op.drop_table("support_drafts")
    op.drop_index("ix_support_attachments_message", table_name="support_attachments")
    op.drop_table("support_attachments")
    op.drop_index("ix_support_messages_history", table_name="support_messages")
    op.drop_index("ix_support_messages_album", table_name="support_messages")
    op.drop_table("support_messages")
    op.drop_table("support_leases")
    op.drop_index(op.f("ix_support_events_thread_id"), table_name="support_events")
    op.drop_table("support_events")
    op.drop_table("support_admin_reads")
    op.drop_index("ix_support_threads_queue", table_name="support_threads")
    op.drop_table("support_threads")
