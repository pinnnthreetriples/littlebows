"""Enable the full access card once, using the first linked archive in the owner's order."""

from alembic import op

revision = "zw1fullgift"
down_revision = "zv1finance"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(
        """INSERT OR REPLACE INTO settings (key, value)
        SELECT 'gift_full_tariff', CAST(id AS TEXT) FROM full_access_tariffs
        WHERE trim(url) <> '' ORDER BY position, id LIMIT 1"""
    )
    op.execute(
        """INSERT INTO settings (key, value)
        SELECT 'gift_full_stars', '3000'
        WHERE EXISTS (SELECT 1 FROM full_access_tariffs WHERE trim(url) <> '')
        ON CONFLICT(key) DO UPDATE SET value = excluded.value WHERE settings.value = '0'"""
    )


def downgrade() -> None:
    # The owner can change these settings after the upgrade.
    pass
