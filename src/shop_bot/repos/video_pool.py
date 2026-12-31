"""Personal rounds over the regular archive. Reservations are issues until returned."""

import asyncio
import os
from dataclasses import dataclass
from pathlib import Path
from secrets import SystemRandom

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.video_peek import VideoPeek
from shop_bot.db.models.video_starter import VideoStarterItem, VideoStarterPlan
from shop_bot.db.models.videos import VideoIssue, VideoLink
from shop_bot.repos.video_history import received
from shop_bot.repos.video_roles import regular

shuffle = SystemRandom().shuffle


@dataclass
class Pool:
    current: list[int]
    following: list[int]

    def size(self) -> int:
        return len(self.current) + len(self.following)

    async def draw(
        self, session: AsyncSession, count: int, *, choices: bool = False
    ) -> list[VideoLink]:
        shuffle(self.current)
        ids = self.current[:count]
        if len(ids) < count and not choices:
            shuffle(self.following)
            ids.extend(self.following[: count - len(ids)])
        if not ids:
            return []
        rows = await session.scalars(select(VideoLink).where(VideoLink.id.in_(ids)))
        links = {link.id: link for link in rows}
        return [links[i] for i in ids]


async def round_number(session: AsyncSession, user_id: int) -> int:
    stmt = select(func.max(VideoIssue.round_number)).where(VideoIssue.user_id == user_id)
    return await session.scalar(stmt) or 1


def sheets(directory: Path) -> set[str]:
    """Scan once off the event loop, avoiding a separate stat call per video."""
    try:
        with os.scandir(directory) as entries:
            return {e.name[:-5] for e in entries if e.name.endswith(".webp") and e.is_file()}
    except FileNotFoundError:
        return set()


async def present(session: AsyncSession, tokens: dict[int, str]) -> set[int]:
    directory = session.info.get("peeks_dir")
    if not tokens or directory is None:
        return set(tokens)
    folder = Path(directory)
    if len(tokens) <= 32:
        return await asyncio.to_thread(
            lambda: {i for i, token in tokens.items() if (folder / f"{token}.webp").is_file()}
        )
    files = await asyncio.to_thread(sheets, folder)
    return {i for i, token in tokens.items() if token in files}


async def _has_reservations(session: AsyncSession, user_id: int, number: int) -> bool:
    held = (
        select(VideoIssue.id)
        .join(VideoLink, VideoLink.id == VideoIssue.link_id)
        .where(
            VideoIssue.user_id == user_id,
            VideoIssue.round_number == number,
            VideoLink.active,
            regular(),
            ~received(),
        )
        .limit(1)
    )
    return await session.scalar(held) is not None


async def pool(session: AsyncSession, user_id: int) -> Pool:
    """Only a purchase can finish one round and start another in the same draw.
    A choice or teaser must never offer a repeat ahead of the last unseen video.
    """
    number = await round_number(session, user_id)
    seen = select(VideoIssue.link_id).where(
        VideoIssue.user_id == user_id, VideoIssue.round_number == number
    )
    starter = (
        select(VideoStarterItem.link_id)
        .join(VideoStarterPlan)
        .where(
            VideoStarterItem.user_id == user_id,
            VideoStarterItem.position >= VideoStarterPlan.next_position,
        )
    )
    stmt = (
        select(VideoLink.id, VideoPeek.token, VideoLink.id.in_(seen))
        .join(VideoPeek)
        .where(
            VideoLink.active, regular(), VideoLink.id.not_in(starter), VideoPeek.state == "ready"
        )
    )
    rows = (await session.execute(stmt)).all()
    ready = await present(session, {i: token for i, token, _ in rows if token})
    fresh = [i for i, _, taken in rows if i in ready and not taken]
    used = [i for i, _, taken in rows if i in ready and taken]
    # A declined reservation must still be drawable in this round.
    if used and await _has_reservations(session, user_id, number):
        return Pool(fresh, [])
    return Pool(fresh, used) if fresh else Pool(used, [])


async def record(
    session: AsyncSession, user_id: int, order_id: int | None, links: list[VideoLink]
) -> None:
    number = await round_number(session, user_id)
    stmt = select(VideoIssue.link_id).where(
        VideoIssue.user_id == user_id,
        VideoIssue.round_number == number,
        VideoIssue.link_id.in_([link.id for link in links]),
    )
    repeats = set(await session.scalars(stmt))
    session.add_all(
        VideoIssue(
            user_id=user_id,
            link_id=link.id,
            order_id=order_id,
            round_number=number + int(link.id in repeats),
        )
        for link in links
    )
    await session.flush()
