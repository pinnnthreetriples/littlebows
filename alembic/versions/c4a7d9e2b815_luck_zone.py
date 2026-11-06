"""luck zone: a free try a day, bought tries, a reminder, prizes with names, no stakes

What this changes in the data:
- `games.free_videos` and `game_tiers.price_cents` go: a try costs the same in every game (a price
  in the settings) and the free try draws from the game's prize pool like any other;
- `game_plays` loses `price_cents` and gets `prize_id` and `day`; the old unique index «one free
  play per game» becomes «one free play per game per day» (the day is the Moscow-time date, filled
  in for the free plays that already happened);
- `game_prizes` gets `title` and `titles` (the prize's own name and its translations);
- `users` gets `game_tries` (bought tries, 0), `luck_reminder` (on) and `luck_reminded_on`; it is
  set to today for everybody, so nobody gets a reminder the moment this is deployed;
- a game whose prizes are all still «1 video» (what the removed product prizes were turned into,
  never set by the owner) gets the new default prize pool in ONE tier «Призы» and is switched on;
  its other tiers and their prizes are deleted. A game with any other prize keeps all its prizes
  and tiers. The wheel's default is 8 sectors: Пусто, 1, 1, 2, 2, 3, 5, 10 videos;
- the «🎰 Испытай удачу» screen gets the button «🎟 Купить попытки» above its last button (only
  while it still has the «Играть» block); the new
  screens («Попытки», «Попытки куплены», «Напоминание») are added by the start-up seed.

Revision ID: c4a7d9e2b815
Revises: c3d8f1a5e692
Create Date: 2026-11-07 18:00:00.000000

"""

from datetime import UTC, datetime
from typing import Sequence, Union
from zoneinfo import ZoneInfo

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = "c4a7d9e2b815"
down_revision: Union[str, Sequence[str], None] = "c3d8f1a5e692"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

SHOP_TZ = ZoneInfo("Europe/Moscow")
TIER_TITLE = "Призы"
# (videos, weight) of the prizes of each game; the chance of a prize is weight / sum of weights.
PRIZES = {
    "wheel": ((0, 50), (1, 22), (1, 12), (2, 6), (2, 4), (3, 3), (5, 2), (10, 1)),
    "dice": ((0, 50), (1, 30), (2, 12), (3, 5), (5, 2), (10, 1)),
    "mines": ((0, 55), (1, 32), (3, 11), (10, 2)),
}
BUY_BUTTON = ("🎟 Купить попытки", "sys:tries")


def _shop_day(created_at: object) -> str:
    moment = datetime.fromisoformat(str(created_at)).replace(tzinfo=UTC)
    return moment.astimezone(SHOP_TZ).date().isoformat()


def _schema() -> None:
    op.drop_index("uq_game_plays_free", table_name="game_plays")
    with op.batch_alter_table("game_plays") as batch:
        batch.drop_column("price_cents")
        batch.add_column(sa.Column("prize_id", sa.Integer(), nullable=True))
        batch.add_column(sa.Column("day", sa.String(length=10), nullable=True))
    bind = op.get_bind()
    for play_id, created in bind.execute(
        sa.text("SELECT id, created_at FROM game_plays WHERE free = 1")
    ).all():
        bind.execute(
            sa.text("UPDATE game_plays SET day = :day WHERE id = :id"),
            {"day": _shop_day(created), "id": play_id},
        )
    op.create_index(
        "uq_game_plays_free_day", "game_plays", ["user_id", "game_id", "day"], unique=True
    )
    with op.batch_alter_table("game_tiers") as batch:
        batch.drop_column("price_cents")
    with op.batch_alter_table("games") as batch:
        batch.drop_column("free_videos")
    with op.batch_alter_table("game_prizes") as batch:
        batch.add_column(sa.Column("title", sa.String(length=64), nullable=True))
        batch.add_column(sa.Column("titles", sa.JSON(), server_default="{}", nullable=False))
    with op.batch_alter_table("users") as batch:
        batch.add_column(sa.Column("game_tries", sa.Integer(), server_default="0", nullable=False))
        batch.add_column(
            sa.Column("luck_reminder", sa.Boolean(), server_default="1", nullable=False)
        )
        batch.add_column(sa.Column("luck_reminded_on", sa.String(length=10), nullable=True))
    today = datetime.now(SHOP_TZ).date().isoformat()
    bind.execute(sa.text("UPDATE users SET luck_reminded_on = :today"), {"today": today})


def _pool(bind, kind: str) -> None:
    game = bind.execute(sa.text("SELECT id FROM games WHERE kind = :k"), {"k": kind}).scalar()
    if game is None:
        return
    tiers = [
        row[0]
        for row in bind.execute(
            sa.text("SELECT id FROM game_tiers WHERE game_id = :g ORDER BY level, id"), {"g": game}
        ).all()
    ]
    counts = []
    for tier in tiers:
        counts += [
            row[0]
            for row in bind.execute(
                sa.text("SELECT videos_count FROM game_prizes WHERE tier_id = :t"), {"t": tier}
            ).all()
        ]
    if any(count != 1 for count in counts):
        return  # the owner has set his own prizes: they stay
    if tiers:
        keep = tiers[0]
        bind.execute(
            sa.text("UPDATE game_tiers SET title = :title, level = 1, enabled = 1 WHERE id = :id"),
            {"title": TIER_TITLE, "id": keep},
        )
    else:
        bind.execute(
            sa.text(
                "INSERT INTO game_tiers (game_id, level, title, enabled) VALUES (:g, 1, :title, 1)"
            ),
            {"g": game, "title": TIER_TITLE},
        )
        keep = bind.execute(
            sa.text("SELECT MAX(id) FROM game_tiers WHERE game_id = :g"), {"g": game}
        ).scalar()
    for tier in tiers:
        bind.execute(sa.text("DELETE FROM game_prizes WHERE tier_id = :t"), {"t": tier})
        if tier != keep:
            bind.execute(
                sa.text("UPDATE game_plays SET tier_id = NULL WHERE tier_id = :t"), {"t": tier}
            )
            bind.execute(sa.text("DELETE FROM game_tiers WHERE id = :t"), {"t": tier})
    for videos, weight in PRIZES[kind]:
        bind.execute(
            sa.text(
                "INSERT INTO game_prizes (tier_id, videos_count, weight, titles) "
                "VALUES (:t, :videos, :weight, '{}')"
            ),
            {"t": keep, "videos": videos, "weight": weight},
        )
    bind.execute(sa.text("UPDATE games SET enabled = 1 WHERE id = :g"), {"g": game})


def _games_screen() -> None:
    """«🎟 Купить попытки» goes above the last button of the games screen."""
    bind = op.get_bind()
    screen = bind.execute(sa.text("SELECT id FROM screens WHERE \"key\" = 'games'")).scalar()
    if screen is None:
        return  # not seeded yet: the start-up seed makes the screen with the button
    own = {"s": screen}
    has = "SELECT COUNT(*) FROM buttons WHERE screen_id = :s AND action = :a"
    if bind.execute(sa.text(has), {"s": screen, "a": BUY_BUTTON[1]}).scalar():
        return
    if not bind.execute(sa.text(has), {"s": screen, "a": "slot:play"}).scalar():
        return  # a screen the owner rebuilt without the «Играть» block is left alone
    last = bind.execute(sa.text("SELECT MAX(row) FROM buttons WHERE screen_id = :s"), own).scalar()
    row = 0 if last is None else last
    bind.execute(
        sa.text("UPDATE buttons SET row = row + 1 WHERE screen_id = :s AND row >= :row"),
        {"s": screen, "row": row},
    )
    bind.execute(
        sa.text(
            "INSERT INTO buttons (screen_id, row, pos, text, texts, action, style, visible) "
            "VALUES (:s, :row, 0, :text, '{}', :action, NULL, 1)"
        ),
        {"s": screen, "row": row, "text": BUY_BUTTON[0], "action": BUY_BUTTON[1]},
    )


def upgrade() -> None:
    _schema()
    bind = op.get_bind()
    for kind in PRIZES:
        _pool(bind, kind)
    _games_screen()


def downgrade() -> None:
    """The columns come back with defaults; the prize pools, prices, names and the tries are not
    restored."""
    bind = op.get_bind()
    bind.execute(sa.text("DELETE FROM buttons WHERE action = 'sys:tries'"))
    with op.batch_alter_table("users") as batch:
        batch.drop_column("luck_reminded_on")
        batch.drop_column("luck_reminder")
        batch.drop_column("game_tries")
    with op.batch_alter_table("game_prizes") as batch:
        batch.drop_column("titles")
        batch.drop_column("title")
    with op.batch_alter_table("games") as batch:
        batch.add_column(sa.Column("free_videos", sa.Integer(), nullable=True))
    with op.batch_alter_table("game_tiers") as batch:
        batch.add_column(
            sa.Column("price_cents", sa.Integer(), server_default="100", nullable=False)
        )
    op.drop_index("uq_game_plays_free_day", table_name="game_plays")
    with op.batch_alter_table("game_plays") as batch:
        batch.drop_column("day")
        batch.drop_column("prize_id")
        batch.add_column(sa.Column("price_cents", sa.Integer(), server_default="0", nullable=False))
    # The old rule allowed one free play per game for good: keep the first of each.
    bind.execute(
        sa.text(
            "UPDATE game_plays SET free = 0 WHERE free = 1 AND id NOT IN "
            "(SELECT MIN(id) FROM game_plays WHERE free = 1 GROUP BY user_id, game_id)"
        )
    )
    op.create_index(
        "uq_game_plays_free",
        "game_plays",
        ["user_id", "game_id"],
        unique=True,
        sqlite_where=sa.text("free = 1"),
        postgresql_where=sa.text("free = 1"),
    )
