"""Retain source URL aliases and repair deliveries created before aliases existed."""

import re
from collections import defaultdict

from alembic import op
import sqlalchemy as sa

revision = "b8f2a7c5d901"
down_revision = "a1f8c2d4e690"
branch_labels = None
depends_on = None


def _normalize(url: str) -> str:
    match = re.fullmatch(r"https?://t\.me/(c/\d+|[a-z0-9_]{4,})/(\d+)/?", url.strip(), re.I)
    if match:
        channel, message_id = match.groups()
        return f"https://t.me/{channel.lower()}/{int(message_id)}"
    return url


def _issued_sources(bind):
    """Recover lost URL aliases only when the complete reservation sequence is intact."""
    sources = {}
    issues_by_order = defaultdict(list)
    for issue in bind.execute(sa.text(
        "SELECT order_id,user_id,link_id FROM video_issues WHERE order_id IS NOT NULL ORDER BY id"
    )).mappings():
        issues_by_order[issue["order_id"]].append(issue)
    orders = bind.execute(sa.text(
        "SELECT id,user_id,content FROM orders WHERE source IN ('video','game')"
    )).mappings().all()
    for order in orders:
        lines = order["content"].splitlines()
        issues = issues_by_order[order["id"]]
        if len(lines) != len(issues) or any(issue["user_id"] != order["user_id"] for issue in issues):
            continue
        for position, (url, issue) in enumerate(zip(lines, issues)):
            sources[(order["id"], position, _normalize(url.strip()))] = issue["link_id"]
    return sources


def upgrade() -> None:
    op.create_table(
        "video_aliases",
        sa.Column("url", sa.String(512), primary_key=True, nullable=False),
        sa.Column("link_id", sa.Integer(), sa.ForeignKey("video_links.id", ondelete="CASCADE"),
                  nullable=False),
    )
    op.create_index("ix_video_aliases_link_id", "video_aliases", ["link_id"])
    bind = op.get_bind()
    links = bind.execute(sa.text(
        "SELECT id,url,file_id,media_kind FROM video_links ORDER BY active DESC,id"
    )).mappings().all()
    targets = {}
    by_id = {}
    for link in links:
        by_id[link["id"]] = link
        targets.setdefault(_normalize(link["url"]), link)
    for alias, link in targets.items():
        bind.execute(sa.text("INSERT INTO video_aliases (url,link_id) VALUES (:url,:link)"),
                     dict(url=alias, link=link["id"]))
    issued = _issued_sources(bind)
    for row in bind.execute(sa.text(
        "SELECT id,order_id,position,url,link_id FROM video_deliveries"
    )).mappings().all():
        link = by_id.get(row["link_id"]) or targets.get(_normalize(row["url"]))
        if link is None:
            source = issued.get((row["order_id"], row["position"], _normalize(row["url"])))
            link = by_id.get(source)
        if link is None:
            continue
        bind.execute(sa.text(
            "UPDATE video_deliveries SET link_id=COALESCE(link_id,:link),"
            "file_id=COALESCE(file_id,:file),media_kind=COALESCE(media_kind,:kind) WHERE id=:id"
        ), dict(id=row["id"], link=link["id"], file=link["file_id"], kind=link["media_kind"]))
        bind.execute(sa.text(
            "INSERT INTO video_aliases (url,link_id) VALUES (:url,:link) ON CONFLICT(url) DO NOTHING"
        ), dict(url=_normalize(row["url"]), link=link["id"]))
    # A restart during a game's reveal must not expose the reserved prize early.
    bind.execute(sa.text(
        "UPDATE video_deliveries SET next_attempt_at=MAX(next_attempt_at,"
        "datetime((SELECT created_at FROM orders WHERE id=order_id),'+30 seconds')) "
        "WHERE status='pending' AND attempts=0 AND started_at IS NULL "
        "AND EXISTS (SELECT 1 FROM orders WHERE id=order_id AND source='game')"
    ))


def downgrade() -> None:
    op.drop_index("ix_video_aliases_link_id", table_name="video_aliases")
    op.drop_table("video_aliases")
