"""Accounts linked by the same (IP + device) pair: who they are, and the groups told to the admins."""

from collections.abc import Iterable
from dataclasses import dataclass
from datetime import datetime

from sqlalchemy import delete, func, select, tuple_, update
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.antifraud import LinkedGroup, LinkedMember, UserSignal
from shop_bot.db.models.room import Payout, StarMove
from shop_bot.db.models.shop import User
from shop_bot.db.models.videos import VideoIssue
from shop_bot.repos.video_history import received

DIFFERENT, FRAUD = "different", "fraud"
Pair = tuple[str, str]  # (ip_hash, ua_hash)


@dataclass(frozen=True)
class LinkedAccount:
    user_id: int
    username: str | None
    banned: bool
    videos: int  # received, however they were got
    stars: int  # won in the games
    payouts: int  # withdrawals asked for


class LinkedRepo:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def linked_to(self, user_id: int) -> list[int]:
        """The other accounts seen with BOTH the IP and the device of `user_id`, by id."""
        mine = select(UserSignal.ip_hash, UserSignal.ua_hash).where(
            UserSignal.user_id == user_id, UserSignal.ip_hash != "", UserSignal.ua_hash != ""
        )
        found = await self.session.scalars(
            select(UserSignal.user_id)
            .where(
                tuple_(UserSignal.ip_hash, UserSignal.ua_hash).in_(mine),
                UserSignal.user_id != user_id,
            )
            .distinct()
            .order_by(UserSignal.user_id)
        )
        return list(found)

    async def _by_user(self, stmt) -> dict[int, int]:
        return {user_id: int(value) for user_id, value in (await self.session.execute(stmt)).all()}

    async def accounts(self, user_ids: Iterable[int]) -> list[LinkedAccount]:
        """What each account got, the ones that got most first."""
        ids = list(user_ids)
        videos = await self._by_user(
            select(VideoIssue.user_id, func.count())
            .where(VideoIssue.user_id.in_(ids), received())
            .group_by(VideoIssue.user_id)
        )
        stars = await self._by_user(
            select(StarMove.user_id, func.sum(StarMove.amount))
            .where(StarMove.user_id.in_(ids), StarMove.kind == "win")
            .group_by(StarMove.user_id)
        )
        payouts = await self._by_user(
            select(Payout.user_id, func.count())
            .where(Payout.user_id.in_(ids))
            .group_by(Payout.user_id)
        )
        users = await self.session.execute(
            select(User.id, User.username, User.banned).where(User.id.in_(ids))
        )
        found = [
            LinkedAccount(i, name, banned, videos.get(i, 0), stars.get(i, 0), payouts.get(i, 0))
            for i, name, banned in users
        ]
        return sorted(found, key=lambda a: (-a.payouts, -a.stars, -a.videos, a.user_id))

    async def new_by_pair(self, since: datetime) -> dict[Pair, set[int]]:
        """Accounts made after `since` by the pair they were seen with; without the blocked ones,
        those already told about, and the pairs the owner called different people."""
        told = select(LinkedMember.user_id)
        allowed = select(LinkedGroup.ip_hash, LinkedGroup.ua_hash).where(
            LinkedGroup.verdict == DIFFERENT
        )
        rows = await self.session.execute(
            select(UserSignal.ip_hash, UserSignal.ua_hash, UserSignal.user_id)
            .join(User, User.id == UserSignal.user_id)
            .where(
                User.created_at >= since,
                User.banned.is_(False),
                UserSignal.ip_hash != "",
                UserSignal.ua_hash != "",
                UserSignal.user_id.not_in(told),
                tuple_(UserSignal.ip_hash, UserSignal.ua_hash).not_in(allowed),
            )
        )
        pairs: dict[Pair, set[int]] = {}
        for ip_hash, ua_hash, user_id in rows:
            pairs.setdefault((ip_hash, ua_hash), set()).add(user_id)
        return pairs

    async def add_group(self, pair: Pair, user_ids: Iterable[int]) -> int:
        group = LinkedGroup(ip_hash=pair[0], ua_hash=pair[1])
        self.session.add(group)
        await self.session.flush()
        self.session.add_all(LinkedMember(group_id=group.id, user_id=i) for i in user_ids)
        await self.session.flush()
        return group.id

    async def drop_group(self, group_id: int) -> None:
        await self.session.execute(delete(LinkedMember).where(LinkedMember.group_id == group_id))
        await self.session.execute(delete(LinkedGroup).where(LinkedGroup.id == group_id))

    async def verdict(self, group_id: int) -> str | None:
        """The owner's answer, "" while there is none; None: no such group."""
        return await self.session.scalar(
            select(LinkedGroup.verdict).where(LinkedGroup.id == group_id)
        )

    async def members(self, group_id: int) -> list[int]:
        found = await self.session.scalars(
            select(LinkedMember.user_id).where(LinkedMember.group_id == group_id)
        )
        return list(found)

    async def decide(self, group_id: int, verdict: str) -> bool:
        """Writes the answer once: of two admins pressing together only the first gets True."""
        done = await self.session.scalar(
            update(LinkedGroup)
            .where(LinkedGroup.id == group_id, LinkedGroup.verdict == "")
            .values(verdict=verdict)
            .returning(LinkedGroup.id)
        )
        return done is not None
