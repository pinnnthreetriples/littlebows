"""One media on a screen: a photo, a GIF or a video, with a spoiler and the text above it.

`screens.photo_file_id` now means «the file id of the media»; `media_kind` says what it is
(`photo` for every existing row), `media_spoiler` and `media_caption_above` are the display
options. The same three columns go to `screen_versions` so that undo brings the media back as it
was. Nothing is rewritten. Every step checks what is already there, so a re-run is harmless.
The downgrade clears the file id of a GIF or a video first: the old code would send it as a photo.
"""

from alembic import op
import sqlalchemy as sa

revision = "u1screenmedia"
down_revision = "t9ownerdiscord"
branch_labels = None
depends_on = None

TABLES = ("screens", "screen_versions")


def _columns() -> list[sa.Column]:
    return [
        sa.Column("media_kind", sa.String(length=12), server_default="photo", nullable=False),
        sa.Column("media_spoiler", sa.Boolean(), server_default="0", nullable=False),
        sa.Column("media_caption_above", sa.Boolean(), server_default="0", nullable=False),
    ]


def _present(table: str) -> set[str]:
    return {c["name"] for c in sa.inspect(op.get_bind()).get_columns(table)}


def upgrade() -> None:
    for table in TABLES:
        have = _present(table)
        missing = [c for c in _columns() if c.name not in have]
        if not missing:
            continue
        with op.batch_alter_table(table) as batch:
            for column in missing:
                batch.add_column(column)


def downgrade() -> None:
    for table in TABLES:
        have = _present(table)
        if "media_kind" in have:
            rows = sa.table(table, sa.column("photo_file_id"), sa.column("media_kind"))
            op.execute(
                sa.update(rows).where(rows.c.media_kind != "photo").values(photo_file_id=None)
            )
        drop = [c.name for c in _columns() if c.name in have]
        if not drop:
            continue
        with op.batch_alter_table(table) as batch:
            for name in drop:
                batch.drop_column(name)
