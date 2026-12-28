"""The video preview («предпоказ», the owner's idea of 17.12, accepted 18.12): before a won video
is opened the page plays its blurred piece (services/peek_queue.py or services/peek_studio.py makes
them, only from that very video). The page gets the pieces' addresses with the cards and the chests.

Off until the owner's switch `video_peek_enabled`: while it is off the page gets no address and the
server gives no piece, so nothing of a half-made feature reaches a player. The owner takes the piece
away from a video he doubts (handlers/admin/video_link.py): it is deleted and never made again."""

from collections.abc import Sequence
from pathlib import Path
from typing import Any

from shop_bot.db.models.videos import VideoLink
from shop_bot.repos.uow import Uow
from shop_bot.services.video_starter import verified

SWITCH = "video_peek_enabled"
PATH = "/next/peek/"


async def on(uow: Uow) -> bool:
    return await uow.settings.get_bool(SWITCH)


def _cut_starts(clips: Sequence[dict[str, Any]] | None) -> list[int]:
    """Frame indices where each spliced clip starts (empty for a single clip)."""
    if not clips or len(clips) <= 1:
        return []
    starts: list[int] = []
    cursor = 0
    for clip in clips:
        starts.append(cursor)
        cursor += max(1, int(clip.get("frames") or 1))
    return starts


def address(
    token: str,
    frames: int | None = None,
    clips: Sequence[dict[str, Any]] | None = None,
) -> str:
    """The piece's URL; legacy 24-frame sheets keep the bare `.webp` address."""
    base = f"{PATH}{token}.webp"
    if frames is None:
        return base
    starts = _cut_starts(clips)
    tail = f"f={frames}"
    if starts:
        tail += "&m=" + ",".join(map(str, starts))
    return f"{base}?{tail}"


async def addresses(uow: Uow, links: list[VideoLink]) -> list[str]:
    """The pieces' addresses in the order of `links`; "" for a video that has none."""
    if not links or not await on(uow):
        return [""] * len(links)
    made = await uow.peeks.pieces([link.id for link in links])
    return [address(*made[link.id]) if link.id in made else "" for link in links]


async def reel_previews(uow: Uow, user_id: int) -> list[str]:
    """Sample without starting or advancing the offer. Never fill missing pieces from another pool."""
    if not await on(uow):
        return []
    links, position = await uow.video_starter.candidate(user_id)
    if position < 0 or not verified(links):
        return []
    ids = [link.id for link in links] if links else None
    pieces = await uow.peeks.some_ready_pieces(3, starter_ids=ids)
    return [address(*piece) for piece in pieces]


def file_of(peeks_dir: Path, token: str) -> Path:
    return peeks_dir / f"{token}.webp"


async def take_away(uow: Uow, link_id: int, peeks_dir: Path) -> None:
    """The video gets no piece: the made one is deleted on commit, and the queue skips it."""
    row = await uow.peeks.keep(link_id)
    old = row.token
    row.state, row.token, row.error = "off", None, ""
    row.manual, row.clips, row.blur, row.frames = False, None, None, None
    if old:
        uow.after_commit(lambda: file_of(peeks_dir, old).unlink(missing_ok=True))


async def give_back(uow: Uow, link_id: int) -> None:
    """Undoes `take_away`: the queue makes the piece again."""
    row = await uow.peeks.get(link_id)
    if row is not None and row.state == "off":
        await uow.peeks.drop(row)
