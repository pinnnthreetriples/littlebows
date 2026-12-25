"""«Скидка» on the wheel: three chests with the sector's percent off, here and now (owner
2026-12-21). The 24-hour coupon on the videos section is a sector of its own (`GamePrize.coupon`,
services/game_discount.py).

The play picks three videos for the player (video_starter.pick, as a purchase would) and holds
them in an order of their own that never leaves for the chat by itself (`NEVER`); the page shows
three closed chests. Opening one costs nothing: the page shows its blurred piece (peek.py) and
the two others'. Then the player buys:
«one» — the video of the chest whose price was tapped, for `unit` tries: any chest still
offered, in any order (`taken` keeps which); the others stay offered («rest»), the last one ends it;
«some» — the videos of the chests picked, one to three, for one payment and in one order;
«all» — the three for 3 × `unit`;
«rest» — after «one», all those still offered at `unit` each (one by one costs what «all» does);
«skip» — nothing: what is still offered goes back to the archive.
The offer burns when the player closes the chests: the page sends «skip» and never shows it again.
A page that is gone says nothing, so an offer still open SALE_TIMEOUT after the play goes back
by the background tick (`expire`), and so does any action that comes later.

The bought videos are an ordinary purchase in the chat: they are never in a deck, so they cannot
be sold for keys. A video costs what one of a win does (video_price.py), less the percent.
Fewer than three videos the archive can give the player: the sector gives its coupon instead
(play.py)."""

import logging
from collections.abc import Sequence
from datetime import datetime, timedelta
from typing import Any

from shop_bot import analytics
from shop_bot.db.models.games import GamePlay
from shop_bot.db.models.sale import SaleChest
from shop_bot.db.models.shop import Order, User
from shop_bot.repos.sale import DONE
from shop_bot.repos.uow import Uow
from shop_bot.repos.video_sequence import NEVER
from shop_bot.services.errors import Notice
from shop_bot.services.games import video_price
from shop_bot.services.games.award import SOURCE, give_videos
from shop_bot.services.games.peek import addresses
from shop_bot.services.i18n import mark, t
from shop_bot.services.video_starter import available, pick
from shop_bot.services.videos import order_name

logger = logging.getLogger(__name__)
COUNT = 3
SALE_TIMEOUT = timedelta(minutes=30)
ONE, SOME, ALL, REST, SKIP = "one", "some", "all", "rest", "skip"
ACTIONS = (ONE, SOME, ALL, REST, SKIP)
HELD, RESTING = "held", "rest"  # and repos.sale.DONE
GONE_NOW = mark("Предложение больше не действует.")
BAD_CHEST = mark("Такого сундука нет.")


async def start(uow: Uow, user: User, play: GamePlay, now: datetime) -> bool:
    """Makes the chests of `play` (a «Скидка» sector won, `now` UTC; the caller commits). False:
    they cannot be made, and the play gives its coupon instead."""
    price = await video_price.price(uow)
    try:
        await available(uow, user.id, COUNT)  # writes nothing: fewer than three, no chests
    except Notice:
        return False
    links = await pick(uow, user.id, COUNT)
    if len(links) < COUNT:
        return False
    order, _ = await give_videos(uow, user, COUNT, hold_until=NEVER, chosen=links)
    if order is None:
        return False
    order.status = "pending"  # not the player's until bought: no history counts it
    unit = video_price.less(price, play.discount_pct)
    await uow.sale.add(
        SaleChest(
            play_id=play.id,
            user_id=user.id,
            percent=play.discount_pct,
            price=await video_price.in_stars(uow, price),
            unit=await video_price.in_stars(uow, unit),
            price_tries=price,
            unit_tries=unit,
            order_id=order.id,
            state=HELD,
            created_at=now,
        )
    )
    return True


async def sale_json(uow: Uow, play: GamePlay, now: datetime) -> dict[str, Any]:
    """The play's chests while they are offered (`now` UTC): {"sale": …}, else {}. The page
    knows the pieces of the videos (peek.py, "" for one without a piece), never the videos."""
    sale = await uow.sale.of_play(play.id)
    if sale is None or sale.state == DONE or now >= sale.created_at + SALE_TIMEOUT:
        return {}
    cards = await uow.deck.cards(sale.order_id) if sale.order_id else []
    pieces = await addresses(uow, [link for _, link in cards])
    peeks = [""] * COUNT  # chest n's piece at n: a bought chest has none here
    for chest, piece in zip(left(sale), pieces, strict=False):
        peeks[chest] = piece
    return {"sale": answer(sale, await _prices(uow, sale)) | {"count": COUNT, "peeks": peeks}}


def left(sale: SaleChest) -> list[int]:
    """The chests still offered, in order: the held order's videos are theirs, one each."""
    return [n for n in range(COUNT) if not sale.taken >> n & 1]


async def _prices(uow: Uow, sale: SaleChest) -> tuple[int, int]:
    """A video's tries before and after the percent: the play's, today's for an offer from before
    the prices in tries."""
    if sale.price_tries is None or sale.unit_tries is None:
        full = await video_price.price(uow)
        return full, video_price.less(full, sale.percent)
    return sale.price_tries, sale.unit_tries


def answer(sale: SaleChest, prices: tuple[int, int], tries: int | None = None) -> dict[str, Any]:
    body: dict[str, Any] = {
        "percent": sale.percent,
        "price": prices[0],
        "unit": prices[1],
        "state": sale.state,
        "chest": sale.chest,
        "bought": sale.bought,
        "taken": [n for n in range(COUNT) if sale.taken >> n & 1],
    }
    if tries is not None:
        body["tries"] = tries
    return body


async def _pay(uow: Uow, sale: SaleChest, videos: int, shown: int | None) -> None:
    """`shown`: the price of one the page shows."""
    _, unit = await _prices(uow, sale)
    cost = unit * videos
    asked = None if shown is None else shown * videos
    sale.paid_bought += await video_price.pay(uow, sale.user_id, sale.play_id, cost, asked)
    sale.paid_tries += cost
    sale.bought += videos


async def _deliver(uow: Uow, order: Order, now: datetime) -> None:
    order.status = "delivered"
    await uow.deliveries.release(order.id, now)


async def _buy(
    uow: Uow, sale: SaleChest, held: Order, chests: Sequence[int], shown: int | None, now: datetime
) -> int | None:
    """The videos of these `chests` (any still offered, in any order) move to an order of their own,
    sent now, for one payment; the others stay held. The last ones send the held order itself. All
    or nothing: with one of them bought already it is a repeat, and nothing changes (None)."""
    if not chests or len(set(chests)) < len(chests) or not set(chests) <= set(range(COUNT)):
        raise Notice(t(BAD_CHEST))
    if any(sale.taken >> chest & 1 for chest in chests):
        return None
    cards, free = await uow.deck.cards(held.id), left(sale)
    await _pay(uow, sale, len(chests), shown)
    sale.taken |= sum(1 << chest for chest in chests)
    sale.chest = chests[-1]
    if len(cards) == len(chests):
        await _deliver(uow, held, now)
        sale.state, sale.settled_at = DONE, now
        return held.id
    bought = await uow.orders.add(
        Order(
            user_id=sale.user_id,
            product_name=order_name(len(chests)),
            price_cents=0,
            discount_cents=0,
            total_cents=0,
            status="pending",
            content="",
            source=SOURCE,
        )
    )
    await uow.deck.split_off(held, bought, [cards[free.index(n)] for n in sorted(chests)], now)
    held.product_name = order_name(len(cards) - len(chests))
    await _deliver(uow, bought, now)
    sale.state = RESTING
    return bought.id


async def _give_back(uow: Uow, sale: SaleChest, held: Order | None, now: datetime) -> None:
    if held is not None:
        held.content = "\n".join(await uow.deck.take_out(held, await uow.deck.cards(held.id)))
        held.status = "cancelled"  # nothing of it was the player's: no delivered order
    sale.state, sale.settled_at = DONE, now


async def _act(
    uow: Uow,
    sale: SaleChest,
    action: str,
    chests: Sequence[int],
    shown: int | None,
    now: datetime,
) -> int | None:
    """Settles `action` on an open offer; the order to send now, if any."""
    held = await uow.orders.get(sale.order_id) if sale.order_id else None
    late = now >= sale.created_at + SALE_TIMEOUT
    if held is None or late or action == SKIP:
        await _give_back(uow, sale, held, now)
        return None
    if action in (ONE, SOME):
        return await _buy(uow, sale, held, chests, shown, now)
    if (action, sale.state) not in ((ALL, HELD), (REST, RESTING)):
        return None  # a repeat: answered as it stands
    await _pay(uow, sale, len(await uow.deck.cards(held.id)), shown)
    await _deliver(uow, held, now)
    sale.taken = (1 << COUNT) - 1
    sale.state, sale.settled_at = DONE, now
    return held.id


async def choose(
    uow: Uow,
    user_id: int,
    play_id: int,
    action: str,
    chests: Sequence[int],
    shown: int | None,
    now: datetime,
) -> tuple[dict[str, Any], int | None]:
    """Settles the player's `action` (`now` UTC; `chests`: those of «one» and «some»; `shown`: the
    price of one video the page shows) and commits: the answer and the order whose videos go to the
    chat now (None: nothing bought by this call). A repeat, or an action on an offer that is over,
    is answered as the offer stands and changes nothing."""
    try:
        await uow.video_starter.lock(user_id)  # the writer lock first: two taps settle once
        sale = await uow.sale.of_play(play_id)
        user = await uow.users.get(user_id)
        if sale is None or user is None or sale.user_id != user_id:
            raise Notice(t(GONE_NOW))
        sent = None
        if sale.state != DONE:
            before = sale.bought
            sent = await _act(uow, sale, action, chests, shown, now)
            if sale.bought != before or sale.state == DONE:  # sent once the commit is done
                props = {"action": action, "percent": sale.percent, "bought": sale.bought}
                analytics.on_commit(
                    uow, user_id, "sale_choice", props | {"paid_tries": sale.paid_tries}
                )
            await uow.commit()
        await uow.refresh(user)
        return answer(sale, await _prices(uow, sale), user.tries_balance), sent
    except BaseException:  # Includes cancellation: never leave a writer lock open.
        await uow.rollback()
        raise


async def expire(uow: Uow, now: datetime) -> None:
    """The offers still open SALE_TIMEOUT after their play give their videos back."""
    for play_id in await uow.sale.open_before(now - SALE_TIMEOUT):
        try:
            sale = await uow.sale.of_play(play_id)
            if sale is None:
                continue
            await uow.video_starter.lock(sale.user_id)  # as `choose`: a tap at this moment waits
            sale = await uow.sale.of_play(play_id)
            if sale is not None and sale.state != DONE:
                held = await uow.orders.get(sale.order_id) if sale.order_id else None
                await _give_back(uow, sale, held, now)
            await uow.commit()
        except Exception:  # one broken offer never stops the others
            logger.exception("The sale offer of play %s did not expire", play_id)
            await uow.rollback()
