"""Choose first purchases deterministically; freeze the offer in the paid transaction."""

from shop_bot.db.models.videos import VideoLink
from shop_bot.repos.uow import Uow
from shop_bot.services.errors import Notice
from shop_bot.services.i18n import t


async def selection(uow: Uow, user_id: int, count: int) -> tuple[list[VideoLink], int]:
    links, position = await uow.video_starter.candidate(user_id)
    chosen = links[:count]
    if position < 0 or any(not link.active for link in chosen):
        raise Notice(t("Видео пока нет в наличии. Загляните позже."))
    if len({link.id for link in links}) != len(links):
        raise Notice(t("Видео пока нет в наличии. Загляните позже."))
    return links, min(count, len(chosen))


async def available(uow: Uow, user_id: int, count: int) -> None:
    _, starter_count = await selection(uow, user_id, count)
    stock = await uow.videos.count()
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
