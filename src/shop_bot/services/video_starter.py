"""One starter cursor for purchases, game prizes and admin gifts."""

import secrets

from shop_bot.db.models.videos import VideoLink
from shop_bot.repos.uow import Uow
from shop_bot.services.errors import Notice
from shop_bot.services.i18n import t


async def selection(uow: Uow, user_id: int, count: int) -> tuple[list[VideoLink], int]:
    links, position = await uow.video_starter.candidate(user_id)
    chosen = links[:count]
    if position < 0 or any(not link.active for link in chosen) or not verified(links):
        raise Notice(t("Видео пока нет в наличии. Загляни позже."))
    starter_count = len(chosen)
    if starter_count == count:
        return links, starter_count
    stock = await uow.videos.count(user_id)
    if stock + starter_count < count:
        if not stock + starter_count:
            raise Notice(t("Видео пока нет в наличии. Загляни позже."))
        raise Notice(
            t(
                "В архиве доступно {count} видео. Выбери меньшее количество.",
                count=stock + starter_count,
            )
        )
    return links, starter_count


async def available(uow: Uow, user_id: int, count: int) -> None:
    await selection(uow, user_id, count)


async def pick(uow: Uow, user_id: int, count: int) -> list[VideoLink]:
    # Serialize the snapshot and cursor even when called outside the invoice claim path.
    await uow.video_starter.lock(user_id)
    links, starter_count = await selection(uow, user_id, count)
    return await _allocate(uow, user_id, count, links, starter_count)


async def _allocate(
    uow: Uow, user_id: int, count: int, links: list[VideoLink], starter_count: int
) -> list[VideoLink]:
    ordinary = (
        await uow.videos.pick(user_id, count - starter_count) if count > starter_count else []
    )
    if len(ordinary) + starter_count != count:
        raise Notice(t("Видео пока нет в наличии. Загляни позже."))
    await uow.video_starter.reserve(user_id, links, starter_count)
    return links[:starter_count] + ordinary


async def pick_choices(uow: Uow, user_id: int, count: int) -> list[VideoLink] | None:
    """Any chest can be taken first, so a set must come from one pool."""
    await uow.video_starter.lock(user_id)
    try:
        links, starters = await selection(uow, user_id, count)
    except Notice:
        return None
    if 0 < starters < count:
        return None
    return await _allocate(uow, user_id, count, links, starters)


async def pick_gift(uow: Uow, user_id: int, count: int) -> list[VideoLink]:
    """The videos of a newbie's scenario prize: first a random 🎁 video of the beginners' archive
    the player has not got (nor has waiting in their plan), then the rest as `pick` gives them.
    A player still on the beginners' offer gets their plan with the 🎁 video first, so the offer
    goes on after it. Nothing marked, or every marked video theirs already: just `pick`."""
    gifts, plan = await _gifts_left(uow, user_id)
    if not gifts:
        return await pick(uow, user_id, count)
    gift = secrets.choice(gifts)
    await _reserve_gifts(uow, user_id, plan, [gift])
    rest = await pick(uow, user_id, count - 1) if count > 1 else []
    return [gift, *rest]


async def pick_gifts(uow: Uow, user_id: int, count: int) -> list[VideoLink]:
    """`count` different 🎁 videos the player has not got (the newbie's chests,
    games/chests.py), held together until the choice; none (an empty list,
    nothing reserved) when the beginners' archive has fewer."""
    gifts, plan = await _gifts_left(uow, user_id)
    if len(gifts) < count:
        return []
    chosen = secrets.SystemRandom().sample(gifts, count)
    if not verified(chosen):  # two marks on the same file: not three different videos
        return []
    await _reserve_gifts(uow, user_id, plan, chosen)
    return chosen


async def _gifts_left(uow: Uow, user_id: int) -> tuple[list[VideoLink], list[VideoLink]]:
    await uow.video_starter.lock(user_id)
    links, position = await uow.video_starter.candidate(user_id)
    if position < 0 or not verified(links) or (links and await uow.video_starter.has_plan(user_id)):
        return [], []  # a started plan already has its order
    allowed = {link.id for link in links}
    taken = await uow.video_starter.taken_ids(user_id)
    gifts = [
        g
        for g in await uow.video_starter.gifts()
        if (not allowed or g.id in allowed) and g.id not in taken and verified([g])
    ]
    return gifts, links


async def _reserve_gifts(
    uow: Uow, user_id: int, plan: list[VideoLink], chosen: list[VideoLink]
) -> None:
    """Keep every held gift in the snapshot so give_back can restore the ones declined."""
    if plan:
        held = {link.id for link in chosen}
        queue = [*chosen, *(link for link in plan if link.id not in held)]
        await uow.video_starter.reserve(user_id, queue, len(chosen))


def verified(links: list[VideoLink]) -> bool:
    return (
        all(v.file_id and v.file_unique_id and v.media_kind in ("video", "document") for v in links)
        and len({v.id for v in links}) == len(links)
        and len({v.file_unique_id for v in links}) == len(links)
    )


async def capacity(uow: Uow, user_id: int | None = None) -> int:
    if user_id is None:
        ordinary = await uow.videos.count()
        offer, position = await uow.video_starter.candidate(0)
        configured = (
            len(offer) if position >= 0 and verified(offer) and all(v.active for v in offer) else 0
        )
        return ordinary + max(configured, await uow.video_starter.pending_capacity())
    links, position = await uow.video_starter.candidate(user_id)
    if position < 0 or not verified(links):
        return 0
    for n, link in enumerate(links):
        if not link.active:
            return n
    return len(links) + await uow.videos.count(user_id)
