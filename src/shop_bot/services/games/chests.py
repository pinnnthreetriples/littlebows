"""The three chests: a win of one video given as a choice of three (owner 2026-12-17: every time,
not only the newbie's scenario video; 2026-12-20: always, the switch and the one card are gone).

Every play in the new game (a deck play, play.py) whose prize is one video, and every such spin of
«Барабаны» (reels/givers.py), gives three different videos in one held order (hold.py), with a
`newbie_chests` row; the page shows three closed chests and learns nothing of the videos before the
choice. A newbie's video step (scenarios.py) takes three 🎁 videos of the beginners' archive
(video_starter.pick_gifts); any other play, or a step with fewer than three of them, takes three
videos as a purchase would (video_starter.pick: when the player has had every video, the ones he got longest ago come
again). Only an archive of fewer than three videos in all gives its one video as a card.

`choose` settles the choice in one transaction, once (a repeat returns the answer given):
«one» — the chest's video is the player's for free;
«some» — the videos of the chests picked, one to three: the first for free, the others for tries
(video_price.py), in one payment;
«all» — the three, as «some» of three;
«sell» — no video, one key (as a sold card of a deck, deck.py), the three go back to the archive.
What «one» and «some» leave stays offered for tries (chest_rest.py).
Nobody answered within HOLD_TIMEOUT: the background tick gives the first video (`settle_late`,
called by deck.py). The scenario ended at the play itself, so its offer follows any outcome.

`deck_sold` / `deck_kept` of the play are set as for a deck: the keys given and the videos kept."""

from collections.abc import Sequence
from datetime import datetime
from typing import Any

from shop_bot import analytics
from shop_bot.db.models.games import GamePlay, GamePrize
from shop_bot.db.models.scenarios import NewbieChest
from shop_bot.db.models.shop import Order
from shop_bot.db.models.videos import VideoIssue, VideoLink
from shop_bot.repos.uow import Uow
from shop_bot.services.errors import Notice
from shop_bot.services.games import chest_rest, record, video_price
from shop_bot.services.games.chest_rest import COUNT, SOME, bits, check
from shop_bot.services.games.hold import HOLD_TIMEOUT, waiting
from shop_bot.services.games.peek import addresses, on
from shop_bot.services.games.scenarios import VIDEO, Scripted
from shop_bot.services.games.shapes.play import Chests
from shop_bot.services.i18n import mark, t
from shop_bot.services.video_starter import available, pick_gifts
from shop_bot.services.video_starter import pick as pick_videos
from shop_bot.services.videos import order_name

ONE, ALL, SELL, LATE = "one", "all", "sell", "late"
ACTIONS = (ONE, SOME, ALL, SELL)
KEYS_FOR_SELL = 1  # the chests are one video's worth: one key, as a sold card
NOT_HELD = mark("Этот выбор недоступен.")
TOO_LATE = mark("Время выбора вышло: первое видео уже отправлено в чат.")


async def price(uow: Uow) -> int:
    """The tries the two others cost: the first video is free."""
    return (COUNT - 1) * await video_price.price(uow)


async def pick(
    uow: Uow, user_id: int, step: Scripted | None, deck: bool, prize: GamePrize
) -> list[VideoLink] | None:
    """The three videos of the chests, when this play gives them; None: the play as before."""
    if not deck or prize.videos_count != 1:
        return None
    if step is not None and step.step == VIDEO and (gifts := await pick_gifts(uow, user_id, COUNT)):
        return gifts
    return await three(uow, user_id)


async def three(uow: Uow, user_id: int) -> list[VideoLink] | None:
    """Three videos as a purchase would take them; None: the archive has fewer."""
    try:
        await available(uow, user_id, COUNT)  # writes nothing: fewer than three, the one video
    except Notice:
        return None
    return await pick_videos(uow, user_id, COUNT)


async def hold(uow: Uow, play: GamePlay) -> None:
    """The chests of the play just made (its order holds the three videos)."""
    tries = await price(uow)
    await uow.chests.add(
        NewbieChest(
            play_id=play.id,
            user_id=play.user_id,
            price=await video_price.in_stars(uow, tries),
            price_tries=tries,
            created_at=play.created_at,
        )
    )


async def chests_json(uow: Uow, chest: NewbieChest, play: GamePlay, now: datetime) -> Chests:
    """What the page knows of the chests before the choice: how many, the price of the two others
    in tries, the seconds left (`now` is UTC); never which videos they hold, only, with the video preview on,
    their blurred pieces in the chests' order (`peeks`, "" for a video without one: peek.py)."""
    left = (play.held_at + HOLD_TIMEOUT - now).total_seconds() if play.held_at else 0
    body: Chests = {
        "count": COUNT,
        "price": await chest_rest.cost(uow, chest),
        "left": max(0, int(left)),
    }
    if await on(uow):
        cards = await uow.deck.cards(play.order_id) if play.order_id else []
        body["peeks"] = await addresses(uow, [link for _, link in cards])
    return body


async def _release(uow: Uow, order: Order, now: datetime) -> None:
    """The kept videos may go to the chat: the order is the player's now (as deck.py does)."""
    if order.status == "pending":
        order.status = "delivered"
    await uow.deliveries.release(order.id, now)


async def _keep(
    uow: Uow,
    order: Order,
    cards: list[tuple[VideoIssue, VideoLink]],
    kept: Sequence[int],
    now: datetime,
) -> None:
    """Only the cards at the places `kept` stay the player's; the others go back to the archive."""
    out = [card for n, card in enumerate(cards) if n not in kept]
    if out:
        lines = await uow.deck.take_out(order, out)
        if lines:
            order.content, order.product_name = "\n".join(lines), order_name(len(lines))
        else:
            order.status = "cancelled"  # nothing kept: no delivered order, no revenue
    if kept:
        await _release(uow, order, now)


async def _settle(
    uow: Uow,
    play: GamePlay,
    chest: NewbieChest,
    outcome: str,
    picked: Sequence[int],
    now: datetime,
) -> None:
    """`picked`: the chests that are the player's now."""
    order = await uow.orders.get(play.order_id) if play.order_id else None
    cards = await uow.deck.cards(order.id) if order is not None else []
    kept = [n for n in picked if n < len(cards)]
    if order is not None and outcome == ONE and len(cards) == COUNT:
        await chest_rest.hold(uow, order, chest, [c for n, c in enumerate(cards) if n not in kept])
        await _release(uow, order, now)
    elif order is not None:
        await _keep(uow, order, cards, kept, now)
    sold = KEYS_FOR_SELL if outcome == SELL else 0
    play.deck_sold, play.deck_kept = sold, len(kept)
    chest.outcome, chest.taken, chest.settled_at = outcome, bits(picked), now
    chest.chest = picked[0] if outcome == ONE else None
    if not await record.chosen(uow, play.id, now, late=outcome == LATE):
        return
    props = {"outcome": outcome, "kept": len(kept), "sold": sold, "paid_tries": chest.paid_tries}
    analytics.on_commit(uow, play.user_id, "chests_choice", props)  # sent once the caller commits


def _outcome(action: str, picked: Sequence[int]) -> tuple[str, Sequence[int]]:
    """How the chests end by the player's `action`, and which of them are his."""
    if action == SELL:
        return SELL, ()
    picked = range(COUNT) if action == ALL else picked
    check(picked)
    return ALL if len(picked) == COUNT else ONE, picked


async def choose(
    uow: Uow,
    user_id: int,
    play_id: int,
    action: str,
    picked: Sequence[int],
    shown: int | None,
    now: datetime,
) -> tuple[dict[str, Any], bool]:
    """Settles the player's choice (`now` is UTC) and commits: the answer and whether this call
    settled it. `picked`: the chests of «one» and «some»; `shown`: the price the page shows for what
    is not free. A repeat returns the choice already made and changes nothing."""
    try:
        await uow.video_starter.lock(user_id)  # the writer lock first: two taps settle once
        play = await uow.games.play_by_id(play_id)
        chest = await uow.chests.of_play(play_id)
        user = await uow.users.get(user_id)
        if play is None or chest is None or user is None or play.user_id != user_id:
            raise Notice(t(NOT_HELD))
        await uow.refresh(play)
        await uow.refresh(user)
        if chest.outcome is not None:
            return chest_rest.answer(chest, user), False
        if not waiting(play, now):
            raise Notice(t(TOO_LATE))
        outcome, picked = _outcome(action, picked)
        if len(picked) > 1:
            await chest_rest.charge(uow, chest, len(picked) - 1, shown)
        if outcome == SELL:
            await uow.wallet.add_keys(user_id, KEYS_FOR_SELL, kind="chest", ref=play.id)
        await _settle(uow, play, chest, outcome, picked, now)
        await uow.commit()
        await uow.refresh(user)
        return chest_rest.answer(chest, user), True
    except BaseException:  # Includes cancellation: never leave a writer lock open.
        await uow.rollback()
        raise


async def settle_late(uow: Uow, play: GamePlay, now: datetime) -> bool:
    """The chests of `play` nobody answered in time get the first video (the play is locked and
    still unsettled; the caller commits). False when the play has no chests."""
    chest = await uow.chests.of_play(play.id)
    if chest is None:
        return False
    await _settle(uow, play, chest, LATE, [0], now)
    return True
