"""One starter cursor for purchases, game prizes and admin gifts."""

import secrets

from shop_bot.db.models.videos import VideoLink
from shop_bot.repos.uow import Uow
from shop_bot.services.errors import Notice
from shop_bot.services.i18n import t
from shop_bot.services.identity import is_discord


async def selection(uow: Uow, user_id: int, count: int) -> tuple[list[VideoLink], int]:
    if is_discord(user_id):  # the starter videos are Telegram files: Discord has none
        return [], 0
    links, position = await uow.video_starter.candidate(user_id)
    chosen = links[:count]
    if position < 0 or any(not link.active for link in chosen):
        raise Notice(t("Видео пока нет в наличии. Загляните позже."))
    if not verified(links):
        raise Notice(t("Видео пока нет в наличии. Загляните позже."))
    return links, min(count, len(chosen))


async def available(uow: Uow, user_id: int, count: int) -> None:
    _, starter_count = await selection(uow, user_id, count)
    stock = await uow.videos.count(user_id)
    if stock + starter_count < count:
        if not stock + starter_count:
            raise Notice(t("Видео пока нет в наличии. Загляните позже."))
        raise Notice(
            t(
                "В архиве доступно {count} видео. Выберите меньшее количество.",
                count=stock + starter_count,
            )
        )


async def pick(uow: Uow, user_id: int, count: int) -> list[VideoLink]:
    # Serialize the snapshot and cursor even when called outside the invoice claim path.
    await uow.video_starter.lock(user_id)
    await available(uow, user_id, count)
    links, starter_count = await selection(uow, user_id, count)
    ordinary = await uow.videos.pick(user_id, count - starter_count)
    if len(ordinary) + starter_count != count:
        raise Notice(t("Видео пока нет в наличии. Загляните позже."))
    await uow.video_starter.reserve(user_id, links, starter_count)
    return links[:starter_count] + ordinary


async def pick_gift(uow: Uow, user_id: int, count: int) -> list[VideoLink]:
    """The videos of a newbie's scenario prize: first a random 🎁 video of the beginners' archive
    the player has not got (nor has waiting in their plan), then the rest as `pick` gives them.
    A player still on the beginners' offer gets their plan with the 🎁 video first, so the offer
    goes on after it. Nothing marked, or every marked video theirs already: just `pick`."""
    gifts = await _gifts_left(uow, user_id)
    if is_discord(user_id) or not gifts:
        return await pick(uow, user_id, count)
    gift = secrets.choice(gifts)
    await _gift_first(uow, user_id, gift, {gift.id})
    rest = await pick(uow, user_id, count - 1) if count > 1 else []
    return [gift, *rest]


async def pick_gifts(uow: Uow, user_id: int, count: int) -> list[VideoLink]:
    """`count` different 🎁 videos the player has not got (the newbie's chests,
    games/chests.py), the first of them taken as `pick_gift` takes its one; none (an empty list,
    nothing reserved) when the beginners' archive has fewer."""
    gifts = [] if is_discord(user_id) else await _gifts_left(uow, user_id)
    if len(gifts) < count:
        return []
    chosen = secrets.SystemRandom().sample(gifts, count)
    if not verified(chosen):  # two marks on the same file: not three different videos
        return []
    await _gift_first(uow, user_id, chosen[0], {link.id for link in chosen})
    return chosen


async def _gifts_left(uow: Uow, user_id: int) -> list[VideoLink]:
    await uow.video_starter.lock(user_id)
    taken = await uow.video_starter.taken_ids(user_id)
    return [g for g in await uow.video_starter.gifts() if g.id not in taken and verified([g])]


async def _gift_first(uow: Uow, user_id: int, gift: VideoLink, skip: set[int]) -> None:
    """A player still on the beginners' offer gets their plan with `gift` first and without the
    `skip` videos, so the offer goes on after it and never repeats them."""
    links, position = await uow.video_starter.candidate(user_id)
    if position == 0 and links and not await uow.video_starter.has_plan(user_id):
        queue = [gift, *(link for link in links if link.id not in skip)][: len(links)]
        await uow.video_starter.reserve(user_id, queue, 1)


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
    if is_discord(user_id):
        return await uow.videos.count(user_id)
    links, position = await uow.video_starter.candidate(user_id)
    if position < 0 or not verified(links):
        return 0
    for n, link in enumerate(links):
        if not link.active:
            return n
    return len(links) + await uow.videos.count(user_id)
