"""The chests of a won video that are left after the first ones (chests.py): any of them is still
offered for the price of one video in tries (video_price.py), as those of a discount are (sale.py).

The first choice does not give the videos not taken back to the archive at once: they move to an
order of their own that waits (`hold`). The page offers them while the chests' screen is open: «some»
buys those named, «rest» all of them (what is bought goes to the chat), «skip» gives them back.
Nobody answered within REST_TIMEOUT: the background tick gives them back (`expire`)."""

import logging
from collections.abc import Sequence
from datetime import datetime, timedelta
from typing import Any

from shop_bot.db.models.games import GamePlay
from shop_bot.db.models.scenarios import NewbieChest
from shop_bot.db.models.shop import Order, User
from shop_bot.db.models.videos import VideoIssue, VideoLink
from shop_bot.repos.uow import Uow
from shop_bot.repos.video_sequence import NEVER
from shop_bot.services.errors import Notice
from shop_bot.services.games import video_price
from shop_bot.services.games.award import SOURCE
from shop_bot.services.i18n import mark, t
from shop_bot.services.videos import order_name

logger = logging.getLogger(__name__)
SOME, REST, SKIP = "some", "rest", "skip"
ACTIONS = (REST, SKIP)
HELD, TAKEN, GONE = "held", "taken", "gone"
COUNT = 3  # the chests of a win
REST_TIMEOUT = timedelta(minutes=10)
GONE_NOW = mark("Предложение больше не действует.")
BAD_CHEST = mark("Такого сундука нет.")


def check(picked: Sequence[int]) -> None:
    """One to three different chests, or a refusal."""
    if not picked or len(set(picked)) < len(picked) or not set(picked) <= set(range(COUNT)):
        raise Notice(t(BAD_CHEST))


def places(taken: int) -> list[int]:
    """The chests of a `taken` (bit n: chest n), in order."""
    return [n for n in range(COUNT) if taken >> n & 1]


def bits(picked: Sequence[int]) -> int:
    return sum(1 << n for n in picked)


async def part(
    uow: Uow, order: Order, moved: list[tuple[VideoIssue, VideoLink]], until: datetime
) -> Order:
    """The `moved` videos leave `order` for an order of their own, sent not before `until`."""
    own = await uow.orders.add(
        Order(
            user_id=order.user_id,
            product_name=order_name(len(moved)),
            price_cents=0,
            discount_cents=0,
            total_cents=0,
            status="pending",  # not the player's until bought: no history counts it
            content="",
            source=SOURCE,
        )
    )
    await uow.deck.split_off(order, own, moved, until)
    order.product_name = order_name(len(order.content.splitlines()))
    return own


async def release(uow: Uow, order: Order, now: datetime) -> None:
    """A bought order is the player's, and its videos may go to the chat."""
    order.status = "delivered"
    await uow.deliveries.release(order.id, now)


async def hold(
    uow: Uow,
    order: Order,
    chest: NewbieChest,
    rest: list[tuple[VideoIssue, VideoLink]],
) -> None:
    """The `rest` videos leave `order` for a waiting order of their own, offered on `chest`."""
    chest.rest_order_id, chest.rest = (await part(uow, order, rest, NEVER)).id, HELD


async def _give_back(uow: Uow, chest: NewbieChest) -> None:
    order = await uow.orders.get(chest.rest_order_id) if chest.rest_order_id else None
    if order is not None:
        order.content = "\n".join(await uow.deck.take_out(order, await uow.deck.cards(order.id)))
        order.status = "cancelled"  # nothing was the player's: no delivered order, no revenue
    chest.rest = GONE


async def cost(uow: Uow, chest: NewbieChest) -> int:
    """The tries the two others cost: the play's price, today's for chests from before it."""
    if chest.price_tries is None:
        return (COUNT - 1) * await video_price.price(uow)
    return chest.price_tries


async def charge(uow: Uow, chest: NewbieChest, videos: int, shown: int | None) -> None:
    """Takes what `videos` of them cost (`shown`: the price the page shows)."""
    tries = await cost(uow, chest) // (COUNT - 1) * videos
    chest.paid_bought += await video_price.pay(uow, chest.user_id, chest.play_id, tries, shown)
    chest.paid_tries += tries


async def _buy(
    uow: Uow,
    play: GamePlay,
    chest: NewbieChest,
    picked: Sequence[int],
    shown: int | None,
    now: datetime,
) -> int | None:
    """The `picked` chests (none named: all that are left) for one payment: the order to send. All or
    nothing: with one of them his already it is a repeat, and nothing changes (None)."""
    held = await uow.orders.get(chest.rest_order_id) if chest.rest_order_id else None
    if held is None:
        raise Notice(t(GONE_NOW))
    left = places(~chest.taken)
    picked = picked or left
    if not set(picked) <= set(left):
        return None
    await charge(uow, chest, len(picked), shown)
    chest.taken |= bits(picked)
    play.deck_kept = (play.deck_kept or 0) + len(picked)
    if len(picked) == len(left):
        chest.rest, bought = TAKEN, held
    else:
        cards = await uow.deck.cards(held.id)
        bought = await part(uow, held, [cards[left.index(n)] for n in sorted(picked)], now)
    await release(uow, bought, now)
    return bought.id


def answer(chest: NewbieChest, user: User) -> dict[str, Any]:
    return {
        "outcome": chest.outcome,
        "chest": chest.chest,
        "keys": user.game_keys,
        "tries": user.tries_balance,
        # read by a page opened before the prices were in tries: without it the stars on it are NaN
        "stars_balance": user.game_stars,
        "rest": chest.rest,
        "taken": places(chest.taken),
    }


async def choose(
    uow: Uow,
    user_id: int,
    play_id: int,
    action: str,
    picked: Sequence[int],
    shown: int | None,
    now: datetime,
) -> tuple[dict[str, Any], int | None]:
    """Settles «some» (the `picked` chests), «rest» (`shown`: the price the page shows) or «skip»
    (`now` is UTC) and commits: the answer and the order to send (the bought videos; None
    otherwise). A repeat answers as before and changes nothing."""
    if action == SOME:
        check(picked)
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
            return answer(chest, user), None
        late = chest.settled_at is None or now >= chest.settled_at + REST_TIMEOUT
        sent = None
        if action == SKIP or late:
            await _give_back(uow, chest)
        else:
            named = picked if action == SOME else []
            sent = await _buy(uow, play, chest, named, shown, now)
        await uow.commit()
        await uow.refresh(user)
        return answer(chest, user), sent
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
