"""Durable delivery queue and retained video identities; existing history is preserved."""
from alembic import op
import sqlalchemy as sa

revision = "a1f8c2d4e690"
down_revision = "b5d2e8f1a374"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("video_links", sa.Column("active", sa.Boolean(), server_default="1", nullable=False))
    op.add_column("video_links", sa.Column("file_id", sa.String(512), nullable=True))
    op.add_column("video_links", sa.Column("file_unique_id", sa.String(128), nullable=True))
    op.add_column("video_links", sa.Column("media_kind", sa.String(16), nullable=True))
    op.create_index("ix_video_links_file_unique_id", "video_links", ["file_unique_id"])
    op.create_index("ix_orders_status", "orders", ["status"])
    op.create_table(
        "video_deliveries",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("order_id", sa.Integer(), sa.ForeignKey("orders.id", ondelete="CASCADE"), nullable=False),
        sa.Column("position", sa.Integer(), nullable=False),
        sa.Column("url", sa.String(512), nullable=False),
        sa.Column("link_id", sa.Integer(), sa.ForeignKey("video_links.id", ondelete="SET NULL")),
        sa.Column("file_id", sa.String(512)),
        sa.Column("media_kind", sa.String(16)),
        sa.Column("status", sa.String(16), nullable=False),
        sa.Column("attempts", sa.Integer(), nullable=False),
        sa.Column("token", sa.String(32)),
        sa.Column("started_at", sa.DateTime()),
        sa.Column("next_attempt_at", sa.DateTime(), server_default=sa.func.now(), nullable=False),
        sa.Column("sent_message_id", sa.Integer()),
        sa.Column("slot_message_id", sa.Integer()),
        sa.Column("last_error", sa.String(512), nullable=False),
        sa.Column("alerted_at", sa.DateTime()),
        sa.Column("created_at", sa.DateTime(), server_default=sa.func.now(), nullable=False),
        sa.UniqueConstraint("order_id", "position", name="uq_video_delivery_position"),
    )
    op.create_index("ix_video_delivery_due", "video_deliveries", ["status", "next_attempt_at"])
    op.create_table("video_send_gates",
                    sa.Column("scope", sa.String(32), primary_key=True),
                    sa.Column("ready_at", sa.DateTime(), nullable=False))
    _legacy_orders()


def _legacy_orders() -> None:
    """There is no acknowledgement for pre-migration sends: do not blindly replay them."""
    import re

    bind = op.get_bind()
    rows = bind.execute(sa.text(
        "SELECT o.id, o.content FROM orders o JOIN invoices i ON i.order_id=o.id "
        "WHERE i.kind='video' AND i.status='delivered' AND i.notified_at IS NULL"
    )).all()
    for order_id, content in rows:
        posts = [(n, url.strip()) for n, url in enumerate(content.splitlines())
                 if re.fullmatch(r"https?://t\.me/(?:c/\d+|[\w]{4,})/\d+/?", url.strip())]
        if not posts:
            continue
        for position, url in posts:
            bind.execute(sa.text(
                "INSERT INTO video_deliveries "
                "(order_id,position,url,link_id,status,attempts,last_error) "
                "VALUES (:order,:position,:url,"
                "(SELECT id FROM video_links WHERE url=:url),'uncertain',0,:error)"
            ), dict(order=order_id, position=position, url=url,
                    error="Заказ создан до очереди доставки: проверьте фактическую отправку."))
        bind.execute(sa.text("UPDATE orders SET status='delivering' WHERE id=:id"), {"id": order_id})
        bind.execute(sa.text("UPDATE invoices SET status='delivering' WHERE order_id=:id"), {"id": order_id})


def downgrade() -> None:
    unfinished = op.get_bind().execute(sa.text(
        "SELECT count(*) FROM video_deliveries WHERE status NOT IN ('sent','cancelled')"
    )).scalar()
    if unfinished:
        raise RuntimeError("Resolve pending video deliveries before downgrading the database")
    op.drop_table("video_send_gates")
    op.drop_table("video_deliveries")
    op.drop_index("ix_orders_status", table_name="orders")
    op.drop_index("ix_video_links_file_unique_id", table_name="video_links")
    with op.batch_alter_table("video_links") as batch:
        for name in ("active", "file_id", "file_unique_id", "media_kind"):
            batch.drop_column(name)
