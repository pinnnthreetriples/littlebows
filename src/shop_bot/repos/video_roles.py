"""The role of a video decides which pool may read it; every pool filter and role write lives here.

regular: the ordinary sale. starter: the beginners' offer. premium: limited releases. A video has
one role and the strongest one wins when two copies of a file meet (premium > starter > regular).
`starter_only` mirrors `channel_role != 'regular'` and is written only here, through the model.
"""

from collections.abc import Iterable
from dataclasses import dataclass
from functools import reduce

from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.sql.elements import ColumnElement

from shop_bot.db.models.video_starter import VideoStarterItem, VideoStarterPlan, VideoStarterSlot
from shop_bot.db.models.videos import ROLES, VideoDiscordSource, VideoLink
from shop_bot.repos.video_aliases import from_channel
from shop_bot.services.identity import Platform

REGULAR, STARTER, PREMIUM = ROLES


class PremiumRemovalBlocked(Exception):
    """Premium videos leave sale in the premium section, never through the ordinary archive."""

    def __init__(self, count: int) -> None:
        self.count = count
        super().__init__("Premium videos cannot be removed from the ordinary archive")


@dataclass(frozen=True)
class Assignment:
    promoted: frozenset[int] = frozenset()
    blocked: frozenset[int] = frozenset()


def regular() -> ColumnElement[bool]:
    return VideoLink.channel_role == REGULAR


def starter() -> ColumnElement[bool]:
    return VideoLink.channel_role == STARTER


def premium() -> ColumnElement[bool]:
    return VideoLink.channel_role == PREMIUM


def deliverable(platform: Platform) -> ColumnElement[bool]:
    """Links a buyer of this messenger can be sold: Discord buyers get the ones with a Discord
    source, Telegram buyers every other."""
    has = (
        select(VideoDiscordSource.link_id)
        .where(VideoDiscordSource.link_id == VideoLink.id)
        .exists()
    )
    return has if platform == "dc" else ~has


def ordinary(platform: Platform) -> ColumnElement[bool]:
    """The ordinary sale of a messenger. Telegram premium has no Discord source, so a delivery
    filter alone would let it through: the role check is part of every ordinary read."""
    return regular() & deliverable(platform)


def stronger(first: str, second: str) -> str:
    return first if ROLES.index(first) >= ROLES.index(second) else second


def role_of(link: VideoLink) -> str:
    return link.channel_role


def strongest(links: Iterable[VideoLink]) -> str:
    return reduce(stronger, (link.channel_role for link in links), REGULAR)


def in_starter_plan() -> ColumnElement[bool]:
    """A video a beginner's order or a buyer's unfinished personal plan still needs."""
    pending = (
        select(VideoStarterItem.link_id)
        .join(VideoStarterPlan)
        .where(VideoStarterItem.position >= VideoStarterPlan.next_position)
    )
    return VideoLink.id.in_(select(VideoStarterSlot.link_id)) | VideoLink.id.in_(pending)


async def promote(session: AsyncSession, link: VideoLink, role: str) -> bool:
    """Raises the role of a link; never lowers it. False when a beginner's plan holds the video
    and the role would be premium: the role stays and the admin is told."""
    if stronger(link.channel_role, role) != role or link.channel_role == role:
        return True
    if role == PREMIUM and await session.scalar(
        select(VideoLink.id).where(VideoLink.id == link.id, in_starter_plan())
    ):
        return False
    link.channel_role = role
    await session.flush()
    return True


async def absorb(session: AsyncSession, survivor: VideoLink, duplicate: VideoLink) -> None:
    """The survivor of a merge of two copies of one file takes the stronger role of the two,
    even when a beginners' plan holds it: a copy that is already premium must not be sold."""
    if stronger(survivor.channel_role, duplicate.channel_role) != survivor.channel_role:
        survivor.channel_role = duplicate.channel_role
        await session.flush()


async def _write(session: AsyncSession, role: str, *where: ColumnElement[bool]) -> None:
    await session.execute(
        update(VideoLink).where(*where).values(channel_role=role, starter_only=role != REGULAR)
    )


async def assign(
    session: AsyncSession,
    main: str,
    starter_channel: str,
    premium_channel: str,
    *,
    link_ids: set[int] | None = None,
) -> Assignment:
    """Sets the role of the videos of each channel, in the order main, starter, premium.

    A premium video is never lowered. A video a beginners' plan needs is not made premium: it
    comes back as blocked and keeps its role."""
    scope = [] if link_ids is None else [VideoLink.id.in_(link_ids)]
    for channel, role in ((main, REGULAR), (starter_channel, STARTER)):
        if channel:
            await _write(session, role, from_channel(channel), ~premium(), *scope)
    if not premium_channel:
        return Assignment()
    candidates = [from_channel(premium_channel), ~premium(), *scope]
    blocked = set(await session.scalars(select(VideoLink.id).where(*candidates, in_starter_plan())))
    promotable = set(
        await session.scalars(select(VideoLink.id).where(*candidates, ~in_starter_plan()))
    )
    if promotable:
        await _write(session, PREMIUM, VideoLink.id.in_(promotable))
    return Assignment(frozenset(promotable), frozenset(blocked))
