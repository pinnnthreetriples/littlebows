"""Which Telegram channel feeds which video role, and the checks that keep the three apart."""

from dataclasses import dataclass

from sqlalchemy import false, func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.content import Setting
from shop_bot.db.models.shop import User
from shop_bot.db.models.videos import VideoLink
from shop_bot.repos.video_aliases import from_channel, targets
from shop_bot.repos.video_roles import (
    PREMIUM,
    REGULAR,
    STARTER,
    Assignment,
    assign,
    in_starter_plan,
    premium,
)
from shop_bot.repos.video_starter import CHANNEL
from shop_bot.services.channel_posts import CHANNEL_KEY, PREMIUM_CHANNEL

ROLE_KEYS = {REGULAR: CHANNEL_KEY, STARTER: CHANNEL, PREMIUM: PREMIUM_CHANNEL}
KEYS = tuple(ROLE_KEYS.values())


class ArchiveSourceRequired(ValueError):
    """An unconfigured ordinary archive must not silently become starter-only."""


class PremiumVideosInChannel(ValueError):
    """A channel that holds premium videos cannot become the main or the beginners' channel."""


class PromotionRequired(ValueError):
    """The premium channel holds ordinary videos: they become premium only once confirmed."""

    def __init__(self, channel: str, promotable: int, blocked: int) -> None:
        self.channel = channel
        self.promotable = promotable
        self.blocked = blocked
        super().__init__("Ordinary videos would become premium")


@dataclass(frozen=True)
class PremiumHolding:
    in_channel: list[VideoLink]
    former: int
    held_back: int


async def locked_sources(session: AsyncSession) -> dict[str, str]:
    """The channel settings, read after taking SQLite's writer lock and refreshed."""
    await session.execute(update(User).where(User.id == 0).values(id=User.id))
    rows = await session.scalars(
        select(Setting).where(Setting.key.in_(KEYS)).execution_options(populate_existing=True)
    )
    return {row.key: row.value for row in rows}


async def read_channels(session: AsyncSession) -> tuple[str, str, str]:
    """(main, beginners', premium) channel settings."""
    rows = await session.execute(select(Setting.key, Setting.value).where(Setting.key.in_(KEYS)))
    values = dict(rows.all())
    return values.get(CHANNEL_KEY, ""), values.get(CHANNEL, ""), values.get(PREMIUM_CHANNEL, "")


async def classify_sources(session: AsyncSession, urls: list[str]) -> Assignment:
    """Roles of the videos behind these addresses, by the channel each one was posted in."""
    known = await targets(session, urls)
    if not known:
        return Assignment()
    main, starter, premium_channel = await read_channels(session)
    return await assign(
        session, main, starter, premium_channel, link_ids={v.id for v in known.values()}
    )


async def route(session: AsyncSession, chat_id: int, username: str | None) -> str | None:
    """The role of the channel a post came from; premium first, so any doubt fails closed."""
    sources = await locked_sources(session)
    references = {str(chat_id), str(chat_id).removeprefix("-100")}
    if username:
        references.add(f"@{username}".lower())
    for role in (PREMIUM, STARTER, REGULAR):
        value = sources.get(ROLE_KEYS[role], "").lower()
        if value and value in references:
            return role
    return None


def same_channel(first: str, second: str) -> bool:
    return first.removeprefix("-100") == second.removeprefix("-100")


def conflicts(channel: str, others: list[str]) -> bool:
    """True when the channel equals another role's channel, or that one is a name not yet
    resolved to an ID, so the difference cannot be proved."""
    return any(
        other and (other.startswith("@") or same_channel(channel, other)) for other in others
    )


async def premium_in(session: AsyncSession, channel: str) -> int:
    count = select(func.count()).select_from(VideoLink).where(premium(), from_channel(channel))
    return int(await session.scalar(count) or 0)


async def promotion_preview(session: AsyncSession, channel: str) -> tuple[int, int]:
    """(active ordinary videos of the channel that would become premium, those a beginners'
    plan holds back)."""
    ours = [VideoLink.active.is_(True), from_channel(channel), ~premium()]
    count = select(func.count()).select_from(VideoLink)
    blocked = int(await session.scalar(count.where(*ours, in_starter_plan())) or 0)
    free = int(await session.scalar(count.where(*ours, ~in_starter_plan())) or 0)
    return free, blocked


async def premium_holding(session: AsyncSession, channel: str) -> PremiumHolding:
    """What the premium section counts: videos of the current channel, premium videos kept from
    earlier channels, and videos of this channel a beginners' plan still holds."""
    mine = from_channel(channel) if channel else false()
    active = VideoLink.active.is_(True)
    links = await session.scalars(
        select(VideoLink).where(active, premium(), mine).order_by(VideoLink.id)
    )
    count = select(func.count()).select_from(VideoLink)
    former = await session.scalar(count.where(active, premium(), ~mine))
    held = await session.scalar(count.where(active, ~premium(), mine, in_starter_plan()))
    return PremiumHolding(list(links), int(former or 0), int(held or 0))
