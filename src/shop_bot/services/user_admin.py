"""What an admin does for one user: gives videos or tries, blocks and unblocks."""

from shop_bot.db.models.shop import Order, User
from shop_bot.repos.uow import Uow
from shop_bot.services.errors import Notice
from shop_bot.services.locks import buy_lock
from shop_bot.services.videos import order_name

GIFT = "gift"  # Order.source of videos an admin gave


async def give_videos(uow: Uow, user_id: int, count: int) -> Order:
    """Hands `count` videos to the user like a purchase does (the ones they have not had first),
    free of charge. Raises Notice when the archive has none. The caller commits and sends them."""
    async with buy_lock:
        if not await uow.videos.count():
            raise Notice("В архиве нет видео: сначала добавьте их в «🎬 Видео».")
        links = await uow.videos.pick(user_id, count)
        order = await uow.orders.add(
            Order(
                user_id=user_id,
                product_name=order_name(len(links)),
                price_cents=0,
                total_cents=0,
                status="delivered",
                content="\n".join(link.url for link in links),
                source=GIFT,
            )
        )
        await uow.videos.issue(user_id, order.id, links)
        return order


async def give_tries(uow: Uow, user_id: int, count: int) -> int:
    """Adds bought-style game tries; returns how many the user has now."""
    await uow.users.add_tries(user_id, count)
    user = await uow.users.get(user_id)
    return user.game_tries if user else count


async def set_banned(uow: Uow, admin_ids: list[int], user: User, banned: bool) -> None:
    """Blocks or unblocks. An admin cannot be blocked: they would lose the panel."""
    if banned and user.id in admin_ids:
        raise Notice("Админа заблокировать нельзя.")
    await uow.users.set_banned(user.id, banned)
