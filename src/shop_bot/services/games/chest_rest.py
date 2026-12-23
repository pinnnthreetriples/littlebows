"""«Забрать оба» (the video preview, peek.py): after the free chest the two other videos are still
offered, for the price of «open all» (the owner, 18.12: 120 ★ as «Открыть все» now).

With the preview on, «one» does not give the two other videos back to the archive at once: they
move to an order of their own that waits (`hold`). The page then offers them while the chests'
screen is open: «rest» buys them (the order goes to the chat), «skip» gives them back. Nobody
answered within REST_TIMEOUT: the background tick gives them back (`expire`)."""

import logging
from datetime import datetime, timedelta
from typing import Any

from shop_bot.db.models.games import GamePlay
from shop_bot.db.models.scenarios import NewbieChest
from shop_bot.db.models.shop import Order
from shop_bot.db.models.videos import VideoIssue, VideoLink
from shop_bot.repos.uow import Uow
from shop_bot.services.errors import Notice
from shop_bot.services.games.award import SOURCE
from shop_bot.services.i18n import mark, t
from shop_bot.services.videos import order_name

logger = logging.getLogger(__name__)
REST, SKIP = "rest", "skip"
ACTIONS = (REST, SKIP)
HELD, TAKEN, GONE = "held", "taken", "gone"
REST_TIMEOUT = timedelta(minutes=10)
NEVER = datetime(9999, 1, 1)  # the queue rows of a held offer wait for the answer, not a time
GONE_NOW = mark("Предложение больше не действует.")
NO_STARS = mark("Не хватает звёзд. Пополните счёт.")


class NoStars(Notice):
    """«Open all» or «Забрать оба» costs more stars than the player has: the page offers to top
    up (it gets error "no_stars") and asks again once they arrive."""


async def hold(
    uow: Uow,
    order: Order,
    chest: NewbieChest,
    rest: list[tuple[VideoIssue, VideoLink]],
) -> None:
    """The `rest` videos leave `order` for a waiting order of their own, offered on `chest`."""
    held = await uow.orders.add(
        Order(
            user_id=order.user_id,
            product_name=order_name(len(rest)),
            price_cents=0,
            discount_cents=0,
            total_cents=0,
            status="pending",  # not the player's until bought: no history counts it
            content="",
            source=SOURCE,
        )
    )
    await uow.deck.split_off(order, held, rest, NEVER)
    order.product_name = order_name(len(order.content.splitlines()))
    chest.rest_order_id, chest.rest = held.id, HELD


async def _give_back(uow: Uow, chest: NewbieChest) -> None:
    order = await uow.orders.get(chest.rest_order_id) if chest.rest_order_id else None
    if order is not None:
        order.content = "\n".join(await uow.deck.take_out(order, await uow.deck.cards(order.id)))
        order.status = "cancelled"  # nothing was the player's: no delivered order, no revenue
    chest.rest = GONE


async def _buy(uow: Uow, play: GamePlay, chest: NewbieChest, now: datetime) -> None:
    if await uow.wallet.change(play.user_id, -chest.price, "chests", play.id) is None:
        raise NoStars(t(NO_STARS))
    order = await uow.orders.get(chest.rest_order_id) if chest.rest_order_id else None
    kept = len(await uow.deck.cards(order.id)) if order is not None else 0
    if order is not None:
        order.status = "delivered"
        await uow.deliveries.release(order.id, now)
    chest.paid += chest.price
    chest.rest = TAKEN
    play.deck_kept = (play.deck_kept or 0) + kept


def answer(chest: NewbieChest, keys: int, stars: int) -> dict[str, Any]:
    return {
        "outcome": chest.outcome,
        "chest": chest.chest,
        "keys": keys,
        "stars_balance": stars,
        "rest": chest.rest,
    }


async def choose(
    uow: Uow, user_id: int, play_id: int, action: str, now: datetime
) -> tuple[dict[str, Any], int | None]:
    """Settles «rest» or «skip» (`now` is UTC) and commits: the answer and the order to send (the
    bought videos; None otherwise). A repeat answers as before and changes nothing."""
    try:
        await uow.video_starter.lock(user_id)  # the writer lock first: two taps settle once
        play = await uow.games.play_by_id(play_id)
        chest = await uow.chests.of_play(play_id)
        user = await uow.users.get(user_id)
        if play is None or chest is None or user is None or play.user_id != user_id:
            raise Notice(t(GONE_NOW))
        await uow.refresh(play)
        await uow.refresh(user)
        if chest.rest != HELD:
            if chest.rest is None:
                raise Notice(t(GONE_NOW))
            return answer(chest, user.game_keys, user.game_stars), None
        late = chest.settled_at is None or now >= chest.settled_at + REST_TIMEOUT
        if action == REST and not late:
            await _buy(uow, play, chest, now)
        else:
            await _give_back(uow, chest)
        await uow.commit()
        await uow.refresh(user)
        sent = chest.rest_order_id if chest.rest == TAKEN else None
        return answer(chest, user.game_keys, user.game_stars), sent
    except BaseException:  # Includes cancellation: never leave a writer lock open.
        await uow.rollback()
        raise


async def expire(uow: Uow, now: datetime) -> None:
    """The offers nobody answered in REST_TIMEOUT give their videos back to the archive."""
    for play_id in await uow.chests.rests_over(now - REST_TIMEOUT):
        try:
            chest = await uow.chests.of_play(play_id)
            if chest is None:
                continue
            await uow.video_starter.lock(chest.user_id)  # as `choose`: a tap at this moment waits
            chest = await uow.chests.of_play(play_id)
            if chest is not None and chest.rest == HELD:
                await _give_back(uow, chest)
            await uow.commit()
        except Exception:  # one broken offer never stops the others
            logger.exception("The rest offer of play %s did not expire", play_id)
            await uow.rollback()
