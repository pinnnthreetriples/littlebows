"""Video widget cards (the «Купить видео» widget), users.video_ui and the widget's own screens.

Additive only: a new table, a new nullable column and two screens (when they do not exist yet).
Revision ID: w1videowidget
Revises: s2supportscreen
"""

import sqlalchemy as sa
from alembic import op

revision = "w1videowidget"
down_revision = "s2supportscreen"
branch_labels = None
depends_on = None

BACK_ICON = "5249324237650414347"
SCREENS = {
    "video_widget": {
        "title": "Карточка покупки видео",
        "rows": [
            [
                ("Обычный экран", "sys:widget_classic", None, None),
                ("В меню", "sys:widget_menu", None, None),
            ]
        ],
    },
    "video_widget_help": {
        "title": "Карточка покупки видео: помощь по заказу",
        "rows": [
            [
                ("Помощь по заказу", "sys:support", None, None),
                ("В меню", "sys:widget_menu", None, None),
            ]
        ],
    },
}


def upgrade() -> None:
    op.create_table(
        "video_widget_cards",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column(
            "user_id",
            sa.BigInteger(),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("chat_id", sa.BigInteger(), nullable=False),
        sa.Column("message_id", sa.Integer()),
        sa.Column("lang", sa.String(8), nullable=False),
        sa.Column("template_version", sa.Integer(), nullable=False),
        sa.Column("status", sa.String(12), nullable=False),
        sa.Column("rev", sa.Integer(), nullable=False),
        sa.Column("count", sa.Integer(), nullable=False),
        sa.Column("invoice_id", sa.Integer(), sa.ForeignKey("invoices.id", ondelete="SET NULL")),
        sa.Column("order_id", sa.Integer(), sa.ForeignKey("orders.id", ondelete="SET NULL")),
        sa.Column("op_nonce", sa.String(24)),
        sa.Column("op_kind", sa.String(8)),
        sa.Column("op_count", sa.Integer()),
        sa.Column("op_total", sa.Integer()),
        sa.Column("op_invoice_id", sa.Integer()),
        sa.Column("op_status", sa.String(10)),
        sa.Column("op_at", sa.DateTime()),
        sa.Column("dirty", sa.Boolean(), nullable=False, server_default="0"),
        sa.Column("dirty_at", sa.DateTime()),
        sa.Column("pub_rev", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("pub_hash", sa.String(40)),
        sa.Column("pub_attempts", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("next_pub_at", sa.DateTime()),
        sa.Column("pub_error", sa.String(120)),
        sa.Column("created_at", sa.DateTime(), nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(), nullable=False, server_default=sa.func.now()),
        sa.UniqueConstraint("chat_id", "message_id", name="uq_video_widget_message"),
    )
    op.create_index("ix_video_widget_user_status", "video_widget_cards", ["user_id", "status"])
    op.create_index("ix_video_widget_invoice", "video_widget_cards", ["invoice_id"])
    op.create_index("ix_video_widget_order", "video_widget_cards", ["order_id"])
    op.create_index("ix_video_widget_dirty", "video_widget_cards", ["dirty", "next_pub_at"])
    op.create_index(
        "uq_video_widget_one_active",
        "video_widget_cards",
        ["user_id"],
        unique=True,
        sqlite_where=sa.text("status = 'active'"),
    )
    with op.batch_alter_table("users") as batch:
        batch.add_column(sa.Column("video_ui", sa.String(8)))
    bind = op.get_bind()
    for key, spec in SCREENS.items():
        _screen(bind, key, spec)


def _screen(bind, key: str, spec: dict) -> None:
    """A screen the owner already has (made by hand, or by an earlier run) is left alone."""
    found = bind.execute(sa.text('SELECT id FROM screens WHERE "key" = :key'), {"key": key}).first()
    if found is not None:
        return
    bind.execute(
        sa.text(
            'INSERT INTO screens ("key", title, text, entities, texts) '
            "VALUES (:key, :title, '', '[]', '{}')"
        ),
        {"key": key, "title": spec["title"]},
    )
    screen_id = bind.execute(
        sa.text('SELECT id FROM screens WHERE "key" = :key'), {"key": key}
    ).scalar_one()
    for row_no, row in enumerate(spec["rows"]):
        for pos, (text, action, style, icon) in enumerate(row):
            bind.execute(
                sa.text(
                    "INSERT INTO buttons "
                    "(screen_id, row, pos, text, action, style, icon_emoji_id, visible, texts) "
                    "VALUES (:id, :row, :pos, :text, :action, :style, :icon, 1, '{}')"
                ),
                {
                    "id": screen_id,
                    "row": row_no,
                    "pos": pos,
                    "text": text,
                    "action": action,
                    "style": style,
                    "icon": icon,
                },
            )


def downgrade() -> None:
    with op.batch_alter_table("users") as batch:
        batch.drop_column("video_ui")
    op.drop_table("video_widget_cards")
