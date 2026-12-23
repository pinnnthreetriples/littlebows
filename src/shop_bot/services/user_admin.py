"""What an admin does for one user: gives videos or tries, blocks and unblocks."""

from shop_bot.db.models.shop import Order, User
from shop_bot.repos.log import note
from shop_bot.repos.uow import Uow
from shop_bot.services import admin_journal
from shop_bot.services.errors import Notice
from shop_bot.services.locks import buy_lock
from shop_bot.services.video_starter import capacity, pick
from shop_bot.services.videos import order_name

GIFT = "gift"  # Order.source of videos an admin gave


async def _note(uow: Uow, action: str, user_id: int, count: int) -> None:
    person = await admin_journal.person(uow, user_id)
    admin_journal.note(uow, uow.actor, action, f"{person}, {count} шт.")


async def give_videos(uow: Uow, user_id: int, count: int) -> Order:
    """Hands `count` videos to the user like a purchase does (the ones they have not had first),
    free of charge. Raises Notice when the archive has none. The caller commits and sends them."""
    await uow.video_starter.lock(user_id)
    async with buy_lock:
        stock = await capacity(uow, user_id)
        if not stock:
            raise Notice("В архиве нет видео: сначала добавьте их в «🎬 Видео».")
        links = await pick(uow, user_id, min(count, stock))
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
        await uow.deliveries.enqueue(order)
        await _note(uow, "videos", user_id, len(links))
        return order


async def give_tries(uow: Uow, user_id: int, count: int) -> int:
    """Gifts game tries (they count as won ones, not bought); returns the user's balance now."""
    await uow.users.add_tries(user_id, count, bonus=True)
    note(uow.session, "tries", user_id, count)
    await _note(uow, "tries", user_id, count)
    user = await uow.users.get(user_id)
    return user.tries_balance if user else count


async def set_banned(uow: Uow, admin_ids: list[int], user: User, banned: bool) -> None:
    """Blocks or unblocks. An admin cannot be blocked: they would lose the panel."""
    if banned and user.id in admin_ids:
        raise Notice("Админа заблокировать нельзя.")
    was = user.banned
    await uow.users.set_banned(user.id, banned)
    if was != banned:  # an old button pressed again changes nothing
        person = await admin_journal.person(uow, user.id)
        admin_journal.note(uow, uow.actor, "ban" if banned else "unban", person)
