"""A won deck of videos: for each card the player chooses «Продать» or «Оставить».

A play made with `deck` whose prize has videos holds them (`game_plays.held_at`, hold.py): the
page does not release them and the 30-second wait does not send them. `choose` settles the
choice in one transaction. Every SOLD video is taken out of the order (its issue and its queue
place are deleted, so the player does not own it and the archive may give it again, as it does
for any video never sent) and gives ONE key (`users.game_keys`, spent in room.py). The kept ones
are released to the chat. An order whose videos were all sold is «cancelled»: it counts as no
delivered order, and as no revenue (it never had a price). A deck nobody answered within
HOLD_TIMEOUT is delivered in full with no keys by `settle_expired`, a step of the background tick
(services/jobs.py); its queue rows were made not before that moment, so they never leave early.
In «Барабаны» the page may also say that cards were `burn`ed: shown for BURN_AFTER with no choice.
They leave the order as the sold ones do and give no key. Only the page can say so, on an open
screen: a player who lost the connection or closed the game has a deck nobody answered, and it is
delivered in full as above. He gains nothing by that, as he could have kept the videos anyway.
The newbie's three chests are a held play too, settled by chests.py (late: the first video)."""

import logging
from datetime import datetime
from typing import Any
from zoneinfo import ZoneInfo

from aiogram import Bot
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot import analytics
from shop_bot.config import Settings
from shop_bot.db.models.games import GamePlay
from shop_bot.db.models.shop import Order
from shop_bot.repos.uow import Uow
from shop_bot.services.errors import Notice
from shop_bot.services.games import record
from shop_bot.services.games.chests import settle_late
from shop_bot.services.games.deliver import send_prize
from shop_bot.services.games.hold import BURN_AFTER, HOLD_TIMEOUT, waiting
from shop_bot.services.games.peek import addresses
from shop_bot.services.games.shapes.play import DeckAnswer, PlayCard
from shop_bot.services.i18n import mark, t
from shop_bot.services.lifetime import utc_now
from shop_bot.services.newbie_offer import made_by, send_offer
from shop_bot.services.videos import order_name

logger = logging.getLogger(__name__)
NOT_HELD = mark("Этот выбор недоступен.")
TOO_LATE = mark("Время выбора вышло: видео уже отправлены в чат.")
BAD_CARD = mark("Такой карточки в этом выигрыше нет.")
CARD_NAME = mark("Видео №{n}")


async def cards_json(uow: Uow, play: GamePlay) -> list[PlayCard]:
    """The deck as the page shows it: a card per video, its id is the video's issue, `peek` the
    address of the video's blurred piece (peek.py; null: none). Only a deck of one video has it:
    two and more are shown without (owner 2026-12-19: the player sells them for keys rather than
    keeps them for what he saw), so their addresses never reach the page."""
    cards = await uow.deck.cards(play.order_id) if play.order_id else []
    peeks = await addresses(uow, [link for _, link in cards]) if len(cards) == 1 else []
    peeks += [""] * (len(cards) - len(peeks))
    return [
        {"id": issue.id, "name": t(CARD_NAME, n=n), "peek": peek or None}
        for n, ((issue, _), peek) in enumerate(zip(cards, peeks, strict=True), 1)
    ]


def _answer(keys: int, play: GamePlay) -> DeckAnswer:
    return {"keys": keys, "sold": play.deck_sold or 0, "kept": play.deck_kept or 0}


async def _release(uow: Uow, order: Order, now: datetime) -> None:
    """The kept videos may go to the chat: the order is the player's now."""
    if order.status == "pending":
        order.status = "delivered"
    await uow.deliveries.release(order.id, now)


async def _open_order(uow: Uow, play: GamePlay, now: datetime) -> Order:
    """The held order the choice is about, while it may still be sold. `now` was read before the
    writer lock: a video the dispatcher took out of the queue meanwhile closes the choice too."""
    if not waiting(play, now):
        raise Notice(t(TOO_LATE))
    order = await uow.orders.get(play.order_id) if play.order_id else None
    if order is None:
        raise Notice(t(NOT_HELD))
    if await uow.deck.started(order.id):
        raise Notice(t(TOO_LATE))
    return order


async def _chosen(uow: Uow, play: GamePlay, now: datetime, *, late: bool) -> None:
    """The deck's videos kept and sold for keys, once committed; `late`: nobody answered in time.
    A spin of «Барабаны» writes it down and sends nothing: the page tells of the whole visit."""
    spun = await uow.reels.spins.of_play(play.id)
    if spun is not None:
        spun.late = late
        return
    await record.chosen(uow, play.id, now, late=late)
    props = {"kept": play.deck_kept or 0, "sold": play.deck_sold or 0, "late": late}
    analytics.on_commit(uow, play.user_id, "deck_choice", props)


async def _burn(uow: Uow, play: GamePlay, count: int, now: datetime) -> None:
    """Checks that `count` cards of the play may burn now, and writes them down on its spin."""
    spun = await uow.reels.spins.of_play(play.id)
    if spun is None or play.held_at is None or now < play.held_at + BURN_AFTER:
        raise Notice(t(NOT_HELD))  # another game's deck, or the time to choose is not over
    spun.burned = count


async def _take_out(uow: Uow, order: Order, play: GamePlay, gone: list[Any]) -> None:
    """The cards sold and burned (`uow.deck.cards` pairs) leave the order: what is kept stays in
    it, or it is cancelled. Each sold one gives a key."""
    kept_lines = await uow.deck.take_out(order, gone)
    if play.deck_sold:
        await uow.wallet.add_keys(play.user_id, play.deck_sold, kind="deck", ref=play.id)
    if play.deck_kept:
        order.content, order.product_name = "\n".join(kept_lines), order_name(len(kept_lines))
    else:
        order.status = "cancelled"


async def choose(
    uow: Uow,
    user_id: int,
    play_id: int,
    sell: list[int],
    now: datetime,
    burn: list[int] | None = None,
) -> tuple[DeckAnswer, bool]:
    """Settles the player's choice for the deck of `play_id` (`now` is UTC) and commits: the cards
    to `sell`, those that `burn`ed («Барабаны»), the rest are kept. Returns
    the answer and whether this call settled it: a repeat returns the answer already given (its
    keys are the balance now) and changes nothing."""
    try:
        await uow.video_starter.lock(user_id)  # the writer lock first: two taps settle once
        play = await uow.games.play_by_id(play_id)
        user = await uow.users.get(user_id)
        if (
            play is None
            or user is None
            or play.user_id != user_id
            or play.held_at is None
            or await uow.chests.of_play(play.id) is not None  # the newbie's chests: chests.py
        ):
            raise Notice(t(NOT_HELD))
        await uow.refresh(play)
        await uow.refresh(user)
        if play.deck_sold is not None:
            return _answer(user.game_keys, play), False
        order = await _open_order(uow, play, now)
        cards = {issue.id: (issue, link) for issue, link in await uow.deck.cards(order.id)}
        sold, burned = set(sell), set(burn or ())
        if not sold | burned <= cards.keys() or sold & burned:
            raise Notice(t(BAD_CARD))
        if burned:
            await _burn(uow, play, len(burned), now)
        gone = [cards[card_id] for card_id in sorted(sold | burned)]
        play.deck_sold, play.deck_kept = len(sold), len(cards) - len(gone)
        if gone:
            await _take_out(uow, order, play, gone)
        if play.deck_kept:
            await _release(uow, order, now)
        await _chosen(uow, play, now, late=False)
        await uow.commit()
        await uow.refresh(user)
        return _answer(user.game_keys, play), True
    except BaseException:  # Includes cancellation: never leave a writer lock open.
        await uow.rollback()
        raise


async def deliver(
    bot: Bot, maker: async_sessionmaker, tz: ZoneInfo, user_id: int, play_id: int
) -> None:
    """After the choice (or the time) the kept videos go to the chat, and the newbie's offer
    follows them when this play ended the scenario with it."""
    async with maker() as session:
        uow = Uow(session)
        play = await uow.games.play_by_id(play_id)
        offer = await made_by(uow, play_id, user_id)
        order_id, kept = (play.order_id, play.deck_kept) if play is not None else (None, 0)
    if order_id is not None and kept:
        await send_prize(bot, maker, order_id)
    if offer:
        await send_offer(bot, maker, user_id, tz)


async def _settle_one(uow: Uow, play_id: int, now: datetime) -> int | None:
    """Settles one deck nobody answered, in full with no keys, and commits: the player's id, or
    None when it was settled meanwhile. A deck whose order is gone has nothing to deliver: it is
    settled with nothing kept, so it does not come back on every tick."""
    play = await uow.games.play_by_id(play_id)
    if play is None:
        return None
    user_id = play.user_id
    await uow.video_starter.lock(user_id)
    await uow.refresh(play)
    if play.deck_sold is not None:
        await uow.rollback()
        return None
    if await settle_late(uow, play, now):  # the newbie's chests: the first video
        await uow.commit()
        return user_id
    order = await uow.orders.get(play.order_id) if play.order_id else None
    play.deck_sold, play.deck_kept = 0, play.videos_count if order is not None else 0
    if order is not None:
        await _release(uow, order, now)
    await _chosen(uow, play, now, late=True)
    await uow.commit()
    return user_id


async def settle_expired(uow: Uow, bot: Bot, maker: async_sessionmaker, config: Settings) -> None:
    """The decks nobody answered in HOLD_TIMEOUT are delivered in full, with no keys. One that
    fails is logged and left for the next tick; the others go on."""
    now = utc_now()
    for play_id in [p.id for p in await uow.games.expired_holds(now - HOLD_TIMEOUT)]:
        try:
            user_id = await _settle_one(uow, play_id, now)
            if user_id is not None:
                await deliver(bot, maker, config.tz, user_id, play_id)
        except Exception as error:  # one broken deck never stops the others or the tick
            await uow.rollback()
            logger.exception("The expired deck of play %s was not settled: %s", play_id, error)
