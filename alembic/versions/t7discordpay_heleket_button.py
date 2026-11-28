"""«💲 Оплатить криптой» (Heleket, Discord) on the payment screen, under the CryptoBot button.

Adds one button to the «Оплата» screen of a database that already has it; Telegram never shows
it (the bot hides it), Discord shows it when Heleket is set up. No data is changed or dropped.
"""

from alembic import op
import sqlalchemy as sa

revision = "t7discordpay"
down_revision = "t6discordidentity"
branch_labels = None
depends_on = None

ACTION = "sys:pay_heleket"
TEXT = "💲 Оплатить криптой"


def upgrade() -> None:
    bind = op.get_bind()
    pay = bind.execute(sa.text("SELECT id FROM screens WHERE \"key\" = 'pay'")).scalar()
    if pay is None:
        return  # not seeded yet: the start-up seed makes the screen with the button
    own = {"s": pay}
    if bind.execute(
        sa.text("SELECT COUNT(*) FROM buttons WHERE screen_id = :s AND action = :a"),
        {**own, "a": ACTION},
    ).scalar():
        return
    after = bind.execute(
        sa.text("SELECT MAX(row) FROM buttons WHERE screen_id = :s AND action = 'sys:pay_crypto'"),
        own,
    ).scalar()
    if after is None:
        after = bind.execute(
            sa.text("SELECT COALESCE(MAX(row), -1) FROM buttons WHERE screen_id = :s"), own
        ).scalar()
    bind.execute(
        sa.text("UPDATE buttons SET row = row + 1 WHERE screen_id = :s AND row > :after"),
        {**own, "after": after},
    )
    bind.execute(
        sa.text(
            "INSERT INTO buttons (screen_id, row, pos, text, texts, action, style, visible) "
            "VALUES (:s, :row, 0, :text, '{}', :action, 'primary', 1)"
        ),
        {**own, "row": after + 1, "text": TEXT, "action": ACTION},
    )


def downgrade() -> None:
    op.execute(f"DELETE FROM buttons WHERE action = '{ACTION}'")
