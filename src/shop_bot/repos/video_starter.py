"""Starter inventory is isolated even while the offer is switched off."""

from sqlalchemy import delete, func, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.content import Setting
from shop_bot.db.models.shop import Order, User
from shop_bot.db.models.video_starter import VideoStarterItem, VideoStarterPlan, VideoStarterSlot
from shop_bot.db.models.videos import VideoAlias, VideoIssue, VideoLink
from shop_bot.repos.settings import SettingsRepo
from shop_bot.repos.video_aliases import from_channel, targets
from shop_bot.repos.video_roles import premium, starter
from shop_bot.services.channel_posts import parse_post

CHANNEL = "video_starter_channel"
ENABLED = "video_starter_enabled"
COUNT = "video_starter_count"


class VideoStarterRepo:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def lock(self, user_id: int) -> None:
        await self.session.execute(update(User).where(User.id == user_id).values(id=User.id))

    async def lock_offer(self) -> None:
        await self.lock(0)
        rows = await self.session.scalars(
            select(Setting)
            .where(Setting.key.in_((CHANNEL, COUNT, ENABLED)))
            .execution_options(populate_existing=True)
        )
        # Consume the result so cached settings are refreshed after obtaining the writer lock.
        list(rows)

    async def sequence(self) -> list[VideoLink]:
        stmt = (
            select(VideoLink)
            .join(VideoStarterSlot)
            .where(starter())
            .order_by(VideoStarterSlot.position)
        )
        return list(await self.session.scalars(stmt.execution_options(populate_existing=True)))

    async def set_sequence(self, links: list[VideoLink]) -> None:
        """The new order; a video marked 🎁 stays marked."""
        gifted = await self.gift_ids()
        await self.session.execute(delete(VideoStarterSlot))
        self.session.add_all(
            VideoStarterSlot(position=n, link_id=link.id, gift=link.id in gifted)
            for n, link in enumerate(links)
        )
        await self.session.flush()

    async def gift_ids(self) -> set[int]:
        """Legacy marks retained for compatibility. They no longer affect draws."""
        stmt = select(VideoStarterSlot.link_id).where(VideoStarterSlot.gift.is_(True))
        return set(await self.session.scalars(stmt))

    async def gifts(self) -> list[VideoLink]:
        """The active beginners' videos marked 🎁, in the order's order."""
        stmt = (
            select(VideoLink)
            .join(VideoStarterSlot)
            .where(starter(), VideoLink.active.is_(True), VideoStarterSlot.gift.is_(True))
            .order_by(VideoStarterSlot.position)
        )
        return list(await self.session.scalars(stmt.execution_options(populate_existing=True)))

    async def toggle_gift(self, link_id: int) -> bool | None:
        """Marks or unmarks the video 🎁; its new mark, None when it is not in the order."""
        slot = await self.session.scalar(
            select(VideoStarterSlot).where(VideoStarterSlot.link_id == link_id)
        )
        if slot is None:
            return None
        slot.gift = not slot.gift
        await self.session.flush()
        return slot.gift

    async def has_plan(self, user_id: int) -> bool:
        return await self.session.get(VideoStarterPlan, user_id) is not None

    async def taken_ids(self, user_id: int) -> set[int]:
        """The videos the user got, and the ones their plan holds."""
        got = select(VideoIssue.link_id).where(VideoIssue.user_id == user_id)
        planned = select(VideoStarterItem.link_id).where(VideoStarterItem.user_id == user_id)
        return set(await self.session.scalars(got.union(planned)))

    async def inventory(self) -> list[VideoLink]:
        channel = await SettingsRepo(self.session).get(CHANNEL)
        if not channel:
            return []
        stmt = select(VideoLink).where(starter(), from_channel(channel)).order_by(VideoLink.id)
        return list(await self.session.scalars(stmt.execution_options(populate_existing=True)))

    async def post_numbers(self, links: list[VideoLink]) -> dict[int, int]:
        channel = await SettingsRepo(self.session).get(CHANNEL)
        prefix = f"https://t.me/c/{channel.removeprefix('-100')}/"
        aliases = await self.session.execute(
            select(VideoAlias.link_id, VideoAlias.url).where(
                VideoAlias.link_id.in_([v.id for v in links]),
                (VideoAlias.channel_id == channel) | VideoAlias.url.startswith(prefix),
            )
        )
        rows = [(link_id, url) for link_id, url in aliases]
        rows += [(v.id, v.url) for v in links if v.url.startswith(prefix)]
        numbers: dict[int, int] = {}
        for link_id, url in rows:
            if post := parse_post(url):
                numbers[link_id] = min(numbers.get(link_id, post[1]), post[1])
        return numbers

    async def resolve(self, urls: list[str]) -> list[VideoLink]:
        known = await targets(self.session, urls)
        return [known[url] for url in urls if url in known]

    async def candidate(self, user_id: int) -> tuple[list[VideoLink], int]:
        """A frozen plan, or today's offer for someone with no allocated videos."""
        plan = await self.session.get(VideoStarterPlan, user_id, populate_existing=True)
        if plan is not None:
            return await self._planned(plan)
        # A premium copy is not "a video the buyer already got": it does not end the beginners' offer.
        allocated = (
            select(VideoIssue.id)
            .join(VideoLink, VideoLink.id == VideoIssue.link_id)
            .where(VideoIssue.user_id == user_id, ~premium())
            .exists()
        )
        ordered = (
            select(Order.id)
            .where(Order.user_id == user_id, Order.source.in_(("video", "game", "gift")))
            .exists()
        )
        purchased = await self.session.scalar(select(or_(allocated, ordered)))
        settings = SettingsRepo(self.session)
        if purchased or not await settings.get_bool(ENABLED, fresh=True):
            return [], 0
        count = await settings.get_int(COUNT, fresh=True)
        links = (await self.sequence())[:count]
        if count < 1 or len(links) < count:
            # Keep a missing slot visible to availability checks; never fall back to random.
            return [], -1
        return links, 0

    async def _waiting(self, plan: VideoStarterPlan) -> bool:
        if plan.target_count <= 0 or plan.next_position != 0:
            return False
        count = await self.session.scalar(
            select(func.count())
            .select_from(VideoStarterItem)
            .where(VideoStarterItem.user_id == plan.user_id)
        )
        return count == 0

    async def _planned(self, plan: VideoStarterPlan) -> tuple[list[VideoLink], int]:
        if await self._waiting(plan):
            # A paid invoice may have frozen N while the global configuration was broken.
            # Preview the repaired current order; reserve installs it only at allocation.
            links = (await self.sequence())[: plan.target_count]
            ready = len(links) == plan.target_count and all(v.active for v in links)
            return (links, 0) if ready else ([], -1)
        stmt = (
            select(VideoLink)
            .join(VideoStarterItem)
            .where(
                VideoStarterItem.user_id == plan.user_id,
                VideoStarterItem.position >= plan.next_position,
                # A started plan outlives a role swap of its channel, but never serves premium.
                ~premium(),
            )
            .order_by(VideoStarterItem.position)
        )
        links = list(await self.session.scalars(stmt.execution_options(populate_existing=True)))
        position = (
            plan.next_position if len(links) == plan.target_count - plan.next_position else -1
        )
        return links, position

    async def pending_capacity(self) -> int:
        stmt = select(func.max(VideoStarterPlan.target_count - VideoStarterPlan.next_position))
        return int(await self.session.scalar(stmt) or 0)

    async def freeze(self, user_id: int) -> None:
        if await self.session.get(VideoStarterPlan, user_id) is not None:
            return
        links, position = await self.candidate(user_id)
        target = (
            len(links)
            if position >= 0
            else max(1, await SettingsRepo(self.session).get_int(COUNT, fresh=True))
        )
        await self.reserve(user_id, links, 0, target_count=target)

    async def reserve(
        self,
        user_id: int,
        links: list[VideoLink],
        consumed: int,
        *,
        target_count: int | None = None,
    ) -> None:
        plan = await self.session.get(VideoStarterPlan, user_id, populate_existing=True)
        if plan is None:
            if not links and target_count is None:
                return
            plan = VideoStarterPlan(
                user_id=user_id,
                next_position=0,
                target_count=len(links) if target_count is None else target_count,
            )
            self.session.add(plan)
            await self.session.flush()
            self._snapshot(user_id, links)
        elif links and consumed:
            if len(links) != plan.target_count - plan.next_position:
                raise ValueError("Cannot restore an incomplete starter plan")
            await self.session.execute(
                delete(VideoStarterItem).where(
                    VideoStarterItem.user_id == user_id,
                    VideoStarterItem.position >= plan.next_position,
                )
            )
            self._snapshot(user_id, links, plan.next_position)
        plan.next_position += consumed
        await self.session.flush()

    async def give_back(self, user_id: int, link_ids: set[int]) -> None:
        """The plan's videos the user gave back (a chest not chosen, a card sold: repos/deck.py)
        come next in his plan again, so the offer loses none (owner 2026-12-19)."""
        plan = await self.session.get(VideoStarterPlan, user_id, populate_existing=True)
        if plan is None or not link_ids:
            return
        mine = VideoStarterItem.user_id == user_id
        stmt = select(VideoStarterItem.position, VideoStarterItem.link_id).where(mine)
        rows = (await self.session.execute(stmt.order_by(VideoStarterItem.position))).all()
        done = [p for p, link in rows if p < plan.next_position and link not in link_ids]
        back = [p for p, link in rows if p < plan.next_position and link in link_ids]
        if not back:
            return
        later = [p for p, _ in rows if p >= plan.next_position]
        # two steps, as (user, position) is the key: the moved ones park on negative places first
        for new, old in enumerate([*done, *back, *later]):
            if new != old:
                park = update(VideoStarterItem).where(mine, VideoStarterItem.position == old)
                await self.session.execute(park.values(position=-1 - new))
        settle = update(VideoStarterItem).where(mine, VideoStarterItem.position < 0)
        await self.session.execute(settle.values(position=-1 - VideoStarterItem.position))
        plan.next_position = len(done)
        await self.session.flush()

    def _snapshot(self, user_id: int, links: list[VideoLink], start: int = 0) -> None:
        self.session.add_all(
            VideoStarterItem(user_id=user_id, position=n, link_id=link.id)
            for n, link in enumerate(links, start)
        )
