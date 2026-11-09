"""Require CAPTCHA for new users; preserve access for existing users."""

from alembic import op
import sqlalchemy as sa

revision = "b4f8d2a6c901"
down_revision = "a3e6c9d1f457"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("users") as batch:
        batch.add_column(sa.Column("captcha_verified", sa.Boolean(), server_default="0", nullable=False))
    op.execute("UPDATE users SET captcha_verified = 1")
    op.create_table(
        "user_captchas",
        sa.Column("user_id", sa.BigInteger(), sa.ForeignKey("users.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("code", sa.String(5), nullable=False),
        sa.Column("expires_at", sa.DateTime(), nullable=False),
        sa.Column("attempts", sa.Integer(), server_default="0", nullable=False),
        sa.Column("sent_at", sa.DateTime()),
    )
    screens = sa.table("screens", sa.column("key"), sa.column("title"), sa.column("text"), sa.column("entities"), sa.column("texts"))
    op.bulk_insert(screens, [
        {"key": "captcha", "title": "Проверка нового пользователя", "text": "🔐 Введите пять цифр с картинки сообщением, чтобы продолжить. Код действует 5 минут.", "entities": "[]", "texts": "{}"},
        {"key": "captcha_locked", "title": "Проверка: попытки исчерпаны", "text": "Попытки закончились. Через 5 минут нажмите /start и получите новую картинку.", "entities": "[]", "texts": "{}"},
    ])


def downgrade() -> None:
    targets = "SELECT id FROM screens WHERE key IN ('captcha', 'captcha_locked')"
    op.execute(f"DELETE FROM buttons WHERE screen_id IN ({targets})")
    op.execute(f"DELETE FROM screen_versions WHERE screen_id IN ({targets})")
    op.execute("DELETE FROM screens WHERE key IN ('captcha', 'captcha_locked')")
    op.drop_table("user_captchas")
    with op.batch_alter_table("users") as batch:
        batch.drop_column("captcha_verified")
