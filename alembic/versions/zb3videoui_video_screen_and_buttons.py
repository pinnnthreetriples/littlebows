"""Video catalog & discount screen polish:
- removes the «Пробники можете выиграть в игровой зоне» line from `videos_regular` (keeping all
  other text and UTF-16 entity offsets intact);
- replaces `video_options` = `10,15,25` with `10,25`;
- colours «✍️ Своё количество» (`sys:video_custom`) blue (`primary`) on `game_discount`.
"""

import json

import sqlalchemy as sa
from alembic import op

revision = "zb3videoui"
down_revision = "zb1economy"
branch_labels = None
depends_on = None

SAMPLES_LINE = "пробники можете выиграть в игровой зоне"


def _utf16(text: str) -> int:
    return len(text.encode("utf-16-le")) // 2


def _cut(text: str, entities: list[dict], start: int, end: int) -> tuple[str, list[dict]]:
    u_start, u_end = _utf16(text[:start]), _utf16(text[:end])
    removed = u_end - u_start
    kept: list[dict] = []
    for entity in entities:
        e_start = int(entity["offset"])
        e_end = e_start + int(entity["length"])
        if e_end <= u_start:
            kept.append(entity)
        elif e_start >= u_end:
            kept.append({**entity, "offset": e_start - removed})
        else:
            new_start = min(e_start, u_start)
            new_end = max(e_end - removed, u_start) if e_end > u_end else u_start
            if new_end > new_start:
                kept.append({**entity, "offset": new_start, "length": new_end - new_start})
    return text[:start] + text[end:], kept


def _strip_samples_line(text: str, entities: list[dict]) -> tuple[str, list[dict]] | None:
    pos = 0
    for raw_line in text.splitlines(keepends=True):
        line = raw_line.rstrip("\r\n")
        if SAMPLES_LINE in line.lower():
            start, end = pos, pos + len(line)
            if text[end:].startswith("\n\n"):
                end += 2
            elif text[:start].endswith("\n\n"):
                start -= 2
            elif text[end:].startswith("\n"):
                end += 1
            elif text[:start].endswith("\n"):
                start -= 1
            return _cut(text, entities, start, end)
        pos += len(raw_line)
    return None


def upgrade() -> None:
    bind = op.get_bind()
    bind.execute(
        sa.text(
            "UPDATE buttons SET style = 'primary' WHERE action = 'sys:video_custom' "
            "AND screen_id = (SELECT id FROM screens WHERE \"key\" = 'game_discount')"
        )
    )
    opt = bind.execute(
        sa.text("SELECT value FROM settings WHERE \"key\" = 'video_options'")
    ).scalar()
    if isinstance(opt, str) and [p.strip() for p in opt.split(",") if p.strip()] == [
        "10",
        "15",
        "25",
    ]:
        bind.execute(sa.text("UPDATE settings SET value = '10,25' WHERE \"key\" = 'video_options'"))
    row = bind.execute(
        sa.text("SELECT id, text, entities FROM screens WHERE \"key\" = 'videos_regular'")
    ).first()
    if row is not None and isinstance(row.text, str):
        entities = json.loads(row.entities or "[]")
        changed = _strip_samples_line(row.text, entities)
        if changed is not None:
            new_text, new_entities = changed
            bind.execute(
                sa.text("UPDATE screens SET text = :text, entities = :entities WHERE id = :id"),
                {
                    "text": new_text,
                    "entities": json.dumps(new_entities, ensure_ascii=False),
                    "id": row.id,
                },
            )


def downgrade() -> None:
    bind = op.get_bind()
    bind.execute(
        sa.text(
            "UPDATE buttons SET style = NULL WHERE action = 'sys:video_custom' "
            "AND screen_id = (SELECT id FROM screens WHERE \"key\" = 'game_discount')"
        )
    )
    opt = bind.execute(
        sa.text("SELECT value FROM settings WHERE \"key\" = 'video_options'")
    ).scalar()
    if opt == "10,25":
        bind.execute(
            sa.text("UPDATE settings SET value = '10,15,25' WHERE \"key\" = 'video_options'")
        )
