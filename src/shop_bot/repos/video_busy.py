"""Main-channel post lookup and live-usage guards before deleting an archive video."""

from typing import NamedTuple

from sqlalchemy import and_, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.games import GamePlay
from shop_bot.db.models.sale import SaleChest
from shop_bot.db.models.scenarios import NewbieChest
from shop_bot.db.models.shop import Order
from shop_bot.db.models.video_delivery import VideoDelivery
from shop_bot.db.models.videos import VideoAlias, VideoIssue, VideoLink
from shop_bot.repos.video_aliases import normalize
from shop_bot.repos.video_channel_sources import same_channel
from shop_bot.repos.video_roles import REGULAR, role_of
from shop_bot.services.channel_posts import parse_post

ChannelPost = tuple[int | str, int]
ACTIVE_DELIVERY_STATUSES = ("pending", "sending", "uncertain")


class BusyReason(NamedTuple):
    """Counts of live flows still referencing a video."""

    open_chests: int
    open_sales: int
    open_decks: int
    active_deliveries: int

    @property
    def any(self) -> bool:
        return bool(
            self.open_chests or self.open_sales or self.open_decks or self.active_deliveries
        )


def _matches_channel(chat_ref: int | str, target: str, alias_channel_id: str | None = None) -> bool:
    if isinstance(chat_ref, int):
        return not target.startswith("@") and same_channel(str(chat_ref), target)
    if target.startswith("@"):
        return chat_ref.lower() == target.lower()
    return bool(alias_channel_id and same_channel(alias_channel_id, target))


def _dedupe_posts(matches: list[ChannelPost]) -> list[ChannelPost]:
    by_msg: dict[int, ChannelPost] = {}
    for chat_ref, msg_id in matches:
        existing = by_msg.get(msg_id)
        if existing is None or (isinstance(existing[0], str) and isinstance(chat_ref, int)):
            by_msg[msg_id] = (chat_ref, msg_id)
    return list(by_msg.values())


def _numeric_id(raw: str | None) -> int | None:
    if not raw or raw.startswith("@"):
        return None
    stripped = raw.removeprefix("-100")
    if stripped.isascii() and stripped.isdigit():
        return int(f"-100{stripped}")
    return None


async def main_channel_posts(
    session: AsyncSession, link: VideoLink, main_channel: str
) -> list[ChannelPost]:
    """All post addresses of `link` that belong to `main_channel`, deduplicated by message id."""
    if not main_channel or role_of(link) != REGULAR:
        return []
    rows = (
        await session.execute(
            select(VideoAlias.url, VideoAlias.channel_id).where(VideoAlias.link_id == link.id)
        )
    ).all()
    candidates: list[tuple[str, str | None]] = [(link.url, None), *rows]
    matches: list[ChannelPost] = []
    for url, alias_ch in candidates:
        parsed = parse_post(url)
        if parsed is None:
            continue
        chat_ref, msg_id = parsed
        if _matches_channel(chat_ref, main_channel, alias_ch):
            numeric = _numeric_id(alias_ch)
            target = numeric if isinstance(chat_ref, str) and numeric is not None else chat_ref
            matches.append((target, msg_id))
    return _dedupe_posts(matches)


def _normalized_url(column):
    return func.replace(func.lower(func.rtrim(func.trim(column), "/")), "http://", "https://")


def _alias_conflicts(
    url: str,
    alias_ch: str | None,
    others: list[str],
    main_channel: str,
) -> bool:
    has_unresolved = any(ch.startswith("@") for ch in others)
    has_numeric = any(not ch.startswith("@") for ch in others)
    if alias_ch and any(not ch.startswith("@") and same_channel(alias_ch, ch) for ch in others):
        return True
    parsed = parse_post(url)
    if parsed is not None and any(_matches_channel(parsed[0], ch, alias_ch) for ch in others):
        return True
    if not has_unresolved and not has_numeric:
        return False
    chat_ref = parsed[0] if parsed is not None else None
    numeric_ch = alias_ch or (str(chat_ref) if isinstance(chat_ref, int) else None)
    if has_unresolved:
        if numeric_ch and (
            not main_channel
            or main_channel.startswith("@")
            or not same_channel(numeric_ch, main_channel)
        ):
            return True
        if (
            isinstance(chat_ref, str)
            and main_channel.startswith("@")
            and chat_ref.lower() != main_channel.lower()
        ):
            return True
    if has_numeric and isinstance(chat_ref, str) and not alias_ch:
        if not main_channel.startswith("@") or chat_ref.lower() != main_channel.lower():
            return True
    return False


async def has_other_role_alias(
    session: AsyncSession,
    link_id: int,
    starter_channel: str,
    premium_channel: str,
    *,
    link_url: str = "",
    main_channel: str = "",
) -> bool:
    """True when `link_url` or any alias belongs to (or may belong to) another role's channel."""
    others = [ch for ch in (starter_channel, premium_channel) if ch]
    if not others:
        return False
    rows = (
        await session.execute(
            select(VideoAlias.url, VideoAlias.channel_id).where(VideoAlias.link_id == link_id)
        )
    ).all()
    candidates: list[tuple[str, str | None]] = [(link_url, None), *rows] if link_url else list(rows)
    return any(
        _alias_conflicts(url, alias_ch, others, main_channel) for url, alias_ch in candidates
    )


def _order_has_video(order_col, link_id: int):
    return (
        select(VideoIssue.id)
        .where(VideoIssue.order_id == order_col, VideoIssue.link_id == link_id)
        .exists()
    )


async def _open_chests(session: AsyncSession, link_id: int) -> int:
    stmt = (
        select(func.count(func.distinct(NewbieChest.play_id)))
        .select_from(NewbieChest)
        .outerjoin(GamePlay, GamePlay.id == NewbieChest.play_id)
        .where(
            or_(
                and_(
                    NewbieChest.outcome.is_(None),
                    _order_has_video(GamePlay.order_id, link_id),
                ),
                and_(
                    NewbieChest.rest == "held",
                    _order_has_video(NewbieChest.rest_order_id, link_id),
                ),
            )
        )
    )
    return int(await session.scalar(stmt) or 0)


async def _open_sales(session: AsyncSession, link_id: int) -> int:
    stmt = (
        select(func.count(SaleChest.play_id))
        .select_from(SaleChest)
        .where(
            SaleChest.state.in_(("held", "rest")),
            _order_has_video(SaleChest.order_id, link_id),
        )
    )
    return int(await session.scalar(stmt) or 0)


async def _open_decks(session: AsyncSession, link_id: int) -> int:
    open_newbie = (
        select(NewbieChest.play_id)
        .where(NewbieChest.play_id == GamePlay.id, NewbieChest.outcome.is_(None))
        .exists()
    )
    stmt = (
        select(func.count(GamePlay.id))
        .select_from(GamePlay)
        .where(
            GamePlay.held_at.is_not(None),
            GamePlay.deck_sold.is_(None),
            ~open_newbie,
            _order_has_video(GamePlay.order_id, link_id),
        )
    )
    return int(await session.scalar(stmt) or 0)


async def _link_urls(session: AsyncSession, link_id: int) -> set[str]:
    link_url = await session.scalar(select(VideoLink.url).where(VideoLink.id == link_id))
    alias_urls = await session.scalars(select(VideoAlias.url).where(VideoAlias.link_id == link_id))
    raw = ([link_url] if link_url else []) + list(alias_urls)
    return {normalize(url).lower().rstrip("/") for url in raw if url}


async def _active_deliveries(session: AsyncSession, link_id: int) -> int:
    urls = await _link_urls(session, link_id)
    match = VideoDelivery.link_id == link_id
    if urls:
        match = or_(
            match,
            and_(VideoDelivery.link_id.is_(None), _normalized_url(VideoDelivery.url).in_(urls)),
        )
    stmt = (
        select(func.count(VideoDelivery.id))
        .select_from(VideoDelivery)
        .join(Order, Order.id == VideoDelivery.order_id)
        .where(
            match,
            VideoDelivery.status.in_(ACTIVE_DELIVERY_STATUSES),
            Order.status != "cancelled",
        )
    )
    return int(await session.scalar(stmt) or 0)


async def busy_state(session: AsyncSession, link_id: int) -> BusyReason:
    """Counts open chests, discount offers, deck holds, and active deliveries using `link_id`."""
    return BusyReason(
        open_chests=await _open_chests(session, link_id),
        open_sales=await _open_sales(session, link_id),
        open_decks=await _open_decks(session, link_id),
        active_deliveries=await _active_deliveries(session, link_id),
    )
