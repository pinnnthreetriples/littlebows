"""Chronological bought-try spend before each delivered money pack.

Shared by `AntifraudRepo` (withdrawal wagering, counting plays and video-chest tries) and
`GiftRepo` (home gifts, counting plays only). Runs flat indexed scans and binary searches in O(P+M)
instead of nested correlated subqueries so active payers with long histories stay fast inside the
spin's write lock."""

from bisect import bisect_left
from dataclasses import dataclass
from datetime import datetime

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.games import GamePlay
from shop_bot.db.models.room import BOUGHT, StarMove, TryKeyMove


@dataclass(frozen=True)
class DeliveredPack:
    invoice_id: int
    stars: int
    tries: int
    discount_pct: int
    delivered_at: datetime


@dataclass(frozen=True)
class _MoveIndex:
    buy_ids: dict[int, int]
    play_refs: set[int]
    spend_ids: list[int]
    spend_prefix: list[int]
    video_times: list[datetime]
    video_prefix: list[int]


async def _load_moves(session: AsyncSession, user_id: int, include_videos: bool) -> _MoveIndex:
    kinds = ("buy", "play", "video") if include_videos else ("buy", "play")
    stmt = (
        select(
            TryKeyMove.id,
            TryKeyMove.kind,
            TryKeyMove.amount,
            TryKeyMove.ref,
            TryKeyMove.created_at,
        )
        .where(
            TryKeyMove.user_id == user_id,
            TryKeyMove.what == BOUGHT,
            TryKeyMove.kind.in_(kinds),
        )
        .order_by(TryKeyMove.id)
    )
    buy_ids: dict[int, int] = {}
    play_refs: set[int] = set()
    spend_ids: list[int] = []
    spend_prefix: list[int] = [0]
    videos: list[tuple[datetime, int]] = []
    for mid, kind, amount, ref, created_at in (await session.execute(stmt)).all():
        if kind == "buy":
            if ref is not None and ref not in buy_ids:
                buy_ids[ref] = mid
            continue
        if kind == "play" and ref is not None:
            play_refs.add(ref)
        elif kind == "video":
            videos.append((created_at, -amount))
        spend_ids.append(mid)
        spend_prefix.append(spend_prefix[-1] + (-amount))
    videos.sort(key=lambda pair: pair[0])
    video_times = [at for at, _ in videos]
    video_prefix = [0]
    for _, count in videos:
        video_prefix.append(video_prefix[-1] + count)
    return _MoveIndex(buy_ids, play_refs, spend_ids, spend_prefix, video_times, video_prefix)


def _count_before(
    pack: DeliveredPack,
    moves: _MoveIndex,
    all_play_times: list[datetime],
    unledgered_times: list[datetime],
    star_times: list[datetime],
    include_videos: bool,
) -> int:
    at_once = bisect_left(star_times, pack.delivered_at)
    bid = moves.buy_ids.get(pack.invoice_id)
    if bid is not None:
        ledger = moves.spend_prefix[bisect_left(moves.spend_ids, bid)]
        return ledger + bisect_left(unledgered_times, pack.delivered_at) - at_once
    vids = (
        moves.video_prefix[bisect_left(moves.video_times, pack.delivered_at)]
        if include_videos
        else 0
    )
    return bisect_left(all_play_times, pack.delivered_at) + vids - at_once


async def packs_before(
    session: AsyncSession,
    user_id: int,
    packs: list[DeliveredPack],
    *,
    include_videos: bool,
    negative_spins_only: bool = False,
) -> list[tuple[int, int, int, int]]:
    """Returns `(stars, tries, discount_pct, spent_before)` in delivery order for `packs`.

    Each pack anchors to its delivery `TryKeyMove` (`id < buy_id`) when present so plays made
    between payment and delivery never count toward the pack, falling back to `delivered_at` for
    pre-ledger rows."""
    if not packs:
        return []
    moves = await _load_moves(session, user_id, include_videos)
    plays = (
        await session.execute(
            select(GamePlay.id, GamePlay.created_at)
            .where(GamePlay.user_id == user_id, GamePlay.source == BOUGHT)
            .order_by(GamePlay.created_at)
        )
    ).all()
    all_times = [at for _, at in plays]
    unledgered = [at for pid, at in plays if pid not in moves.play_refs]
    star_cond = [StarMove.user_id == user_id, StarMove.kind == "spin"]
    if negative_spins_only:
        star_cond.append(StarMove.amount < 0)
    star_times = sorted(
        (await session.scalars(select(StarMove.created_at).where(*star_cond))).all()
    )
    ordered = sorted(
        packs, key=lambda p: (p.delivered_at, moves.buy_ids.get(p.invoice_id, 10**18), p.invoice_id)
    )
    return [
        (
            p.stars,
            p.tries,
            p.discount_pct,
            _count_before(p, moves, all_times, unledgered, star_times, include_videos),
        )
        for p in ordered
    ]
