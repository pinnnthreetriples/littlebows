"""The same random draw for purchases, prizes, gifts and independent reel teasers."""

from secrets import SystemRandom

from shop_bot.db.models.videos import VideoLink
from shop_bot.repos.uow import Uow
from shop_bot.repos.video_pool import Pool, pool, present
from shop_bot.services.errors import Notice
from shop_bot.services.i18n import t

shuffle = SystemRandom().shuffle


async def starters(uow: Uow, user_id: int) -> tuple[list[VideoLink], list[VideoLink]]:
    links, position = await uow.video_starter.candidate(user_id)
    if position < 0 or not verified(links):
        raise Notice(t("Видео пока нет в наличии. Загляни позже."))
    if not links:
        return [], []
    pieces = await uow.peeks.pieces([link.id for link in links])
    ready_ids = await present(uow.session, {i: piece[0] for i, piece in pieces.items()})
    ready = [link for link in links if link.id in ready_ids]
    waiting = [link for link in links if link.id not in ready_ids]
    return ready, waiting


async def selection(
    uow: Uow, user_id: int, count: int, *, choices: bool = False
) -> tuple[list[VideoLink], int, Pool]:
    ready, waiting = await starters(uow, user_id)
    ordinary = Pool([], [])
    if count > len(ready) and not waiting:
        ordinary = await pool(uow.session, user_id)
    stock = len(ready) + (len(ordinary.current) if choices else ordinary.size())
    if stock < count:
        if not stock:
            raise Notice(t("Видео пока нет в наличии. Загляни позже."))
        raise Notice(t("В архиве доступно {count} видео. Выбери меньшее количество.", count=stock))
    shuffle(ready)
    return ready + waiting, min(count, len(ready)), ordinary


async def previews(uow: Uow, user_id: int, count: int) -> list[VideoLink]:
    """Never advance a plan or mix a teaser with the next pool."""
    try:
        ready, waiting = await starters(uow, user_id)
    except Notice:
        return []
    if ready or waiting:
        shuffle(ready)
        return ready[:count]
    ordinary = await pool(uow.session, user_id)
    return await ordinary.draw(uow.session, count, choices=True)


async def available(uow: Uow, user_id: int, count: int) -> None:
    await selection(uow, user_id, count)


async def pick(uow: Uow, user_id: int, count: int, *, choices: bool = False) -> list[VideoLink]:
    await uow.video_starter.lock(user_id)
    links, n, ordinary = await selection(uow, user_id, count, choices=choices)
    extra = await ordinary.draw(uow.session, count - n, choices=choices)
    if len(extra) + n != count:
        raise Notice(t("Видео пока нет в наличии. Загляни позже."))
    await uow.video_starter.reserve(user_id, links, n)
    return links[:n] + extra


async def pick_choices(uow: Uow, user_id: int, count: int) -> list[VideoLink] | None:
    try:
        return await pick(uow, user_id, count, choices=True)
    except Notice:
        return None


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
    try:
        ready, waiting = await starters(uow, user_id)
    except Notice:
        return 0
    return len(ready) if waiting else len(ready) + await uow.videos.count(user_id)
