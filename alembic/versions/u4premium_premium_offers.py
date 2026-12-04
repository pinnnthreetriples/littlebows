"""Premium videos: editions with a stock, the copies held or sold, the buyers who wait.

ADDS ONLY. Three tables (`premium_offers`, `premium_purchases`, `premium_waiters`) with the partial
unique indexes that keep one live copy per buyer, and the two screens of the purchase
(`premium_bought`, `premium_oversold`) for databases that already exist. Nothing is rewritten.
Nothing is on sale until an admin publishes an offer. The downgrade drops the tables, so it loses
the purchases: roll back the code, not the migration.
"""

from alembic import op
import sqlalchemy as sa

revision = "u4premium"
down_revision = "u3videoroles"
branch_labels = None
depends_on = None

BACK_ICON = "5249324237650414347"
# The screens as seeded (services/seed_premium.py), frozen here: (title, text, buttons), a button is
# (text, action, style, icon).
HOME = ("🏠 В главное меню", "screen:main", None, None)
SCREENS = {
    "premium_bought": (
        "Премиум: выдан",
        "✅ Спасибо за покупку! Премиум-видео уже в чате.",
        (("📂МОЙ АРХИВ📂", "sys:archive", None, None), HOME),
    ),
    "premium_oversold": (
        "Премиум: копии закончились",
        "Копии закончились. Обратитесь в поддержку.",
        (("✉️ Написать менеджеру", "screen:support", "primary", None), HOME),
    ),
}
LIVE = "status IN ('held','sold')"


def _tables() -> set[str]:
    return set(sa.inspect(op.get_bind()).get_table_names())


def _indexes(table: str) -> set[str]:
    return {index["name"] for index in sa.inspect(op.get_bind()).get_indexes(table)}


def _fk(column: str, target: str, ondelete: str, **kwargs) -> sa.Column:
    return sa.Column(
        column,
        sa.BigInteger() if column == "user_id" else sa.Integer(),
        sa.ForeignKey(target, ondelete=ondelete),
        **kwargs,
    )


def _create_offers() -> None:
    op.create_table(
        "premium_offers",
        sa.Column("id", sa.Integer(), primary_key=True),
        _fk("link_id", "video_links.id", "RESTRICT", nullable=False, unique=True),
        sa.Column("name", sa.String(64), nullable=False),
        sa.Column("names", sa.JSON(), nullable=False, server_default="{}"),
        sa.Column("description", sa.Text(), nullable=False),
        sa.Column("entities", sa.JSON(), nullable=False, server_default="[]"),
        sa.Column("texts", sa.JSON(), nullable=False, server_default="{}"),
        sa.Column("media_kind", sa.String(12), nullable=False, server_default="photo"),
        sa.Column("media_file_id", sa.String(512)),
        sa.Column("price_stars", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("price_cents", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("stock_total", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("status", sa.String(16), nullable=False, server_default="draft"),
        sa.Column("starts_at", sa.DateTime()),
        sa.Column("ends_at", sa.DateTime()),
        sa.Column("position", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("created_at", sa.DateTime(), nullable=False, server_default=sa.func.now()),
        sa.CheckConstraint("stock_total >= 0", name="ck_premium_offers_stock"),
    )


def _create_purchases() -> None:
    op.create_table(
        "premium_purchases",
        sa.Column("id", sa.Integer(), primary_key=True),
        _fk("offer_id", "premium_offers.id", "RESTRICT", nullable=False),
        _fk("user_id", "users.id", "CASCADE", nullable=False),
        _fk("invoice_id", "invoices.id", "SET NULL", unique=True),
        sa.Column("status", sa.String(12), nullable=False, server_default="held"),
        sa.Column("expires_at", sa.DateTime()),
        _fk("order_id", "orders.id", "SET NULL"),
        sa.Column("alerted_at", sa.DateTime()),
        sa.Column("created_at", sa.DateTime(), nullable=False, server_default=sa.func.now()),
    )


def _create_waiters() -> None:
    op.create_table(
        "premium_waiters",
        sa.Column("id", sa.Integer(), primary_key=True),
        _fk("offer_id", "premium_offers.id", "CASCADE"),
        _fk("user_id", "users.id", "CASCADE", nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False, server_default=sa.func.now()),
        sa.Column("notify_due", sa.Boolean(), nullable=False, server_default="0"),
        sa.Column("notified_at", sa.DateTime()),
        sa.UniqueConstraint("offer_id", "user_id", name="uq_premium_waiters_offer_user"),
    )


def _index(name: str, table: str, columns: list[str], *, where: str | None = None) -> None:
    if name in _indexes(table):
        return
    op.create_index(
        name,
        table,
        columns,
        unique=where is not None,
        sqlite_where=sa.text(where) if where else None,
    )


def _screen_id(bind, key: str):
    return bind.execute(sa.text('SELECT id FROM screens WHERE "key" = :k'), {"k": key}).scalar()


def _insert_screen(bind, key: str, spec: tuple) -> None:
    title, text, buttons = spec
    bind.execute(
        sa.text(
            'INSERT INTO screens ("key", title, text, entities, texts) '
            "VALUES (:k, :title, :text, '[]', '{}')"
        ),
        {"k": key, "title": title, "text": text},
    )
    screen = _screen_id(bind, key)
    for row, (label, action, style, icon) in enumerate(buttons):
        bind.execute(
            sa.text(
                "INSERT INTO buttons (screen_id, row, pos, text, texts, action, style, "
                "icon_emoji_id, visible) VALUES (:s, :row, 0, :text, '{}', :a, :style, :icon, 1)"
            ),
            {"s": screen, "row": row, "text": label, "a": action, "style": style, "icon": icon},
        )


def _drop_screen(bind, key: str) -> None:
    ids = 'SELECT id FROM screens WHERE "key" = :k'
    bind.execute(sa.text(f"DELETE FROM buttons WHERE screen_id IN ({ids})"), {"k": key})
    bind.execute(sa.text(f"DELETE FROM screen_versions WHERE screen_id IN ({ids})"), {"k": key})
    bind.execute(sa.text('DELETE FROM screens WHERE "key" = :k'), {"k": key})


def upgrade() -> None:
    for name, create in (
        ("premium_offers", _create_offers),
        ("premium_purchases", _create_purchases),
        ("premium_waiters", _create_waiters),
    ):
        if name not in _tables():
            create()
    _index("uq_premium_one_copy", "premium_purchases", ["offer_id", "user_id"], where=LIVE)
    _index("ix_premium_purchases_offer_id_status", "premium_purchases", ["offer_id", "status"])
    _index("uq_premium_waiters_general", "premium_waiters", ["user_id"], where="offer_id IS NULL")
    _index("ix_premium_waiters_offer_id_notify_due", "premium_waiters", ["offer_id", "notify_due"])
    bind = op.get_bind()
    if _screen_id(bind, "main") is None:
        return  # not seeded yet: the start-up seed makes every screen
    for key, spec in SCREENS.items():
        if _screen_id(bind, key) is None:
            _insert_screen(bind, key, spec)


def downgrade() -> None:
    bind = op.get_bind()
    for key in SCREENS:
        _drop_screen(bind, key)
    for name in ("premium_waiters", "premium_purchases", "premium_offers"):
        if name in _tables():
            op.drop_table(name)
