"""One play of a game: the server draws the prize and gives the videos (or a try, or a discount).

A play uses the free try of the day first (one per shop day for all the games, daily.py); with
that spent it takes a won try (`users.bonus_tries`, any game), then a bought one
(`users.game_tries`). With none it raises NoTries and nothing happens. The play records which it
spent (`source`). A free play is told apart by its `day`; a user's plays go one by one (the
locks of `play`), so a double tap, a second tab or another game cannot take a second one. A prize that is a try is added
to `users.bonus_tries` in the same transaction: no order, no message in the chat. The day's first
free play may also give the daily streak's gift (streak.py), in the same transaction too.
A prize that is a discount gives, in the new game's page, three chests with its percent off
(sale.py); a coupon sector, or chests that cannot be made, give the personal 24-hour code instead
(game_discount.py). Either is made in the same transaction too.

The try a play will spend is known before the draw: the draw depends on it (the hidden limits of
policy.py hold for the free and won tries, a bought one draws by its own weights). The play then
spends exactly that try; the prize list and the wheel's sectors stay the same either way.

A newbie's free and won plays go by their scenario instead (scenarios.py): the step's prize, no
hidden limits; the run starts and moves in the play's transaction."""

import random
import secrets
from dataclasses import dataclass, field, replace
from datetime import datetime, tzinfo
from typing import Any

from shop_bot.db.models.games import Game, GamePlay, GamePrize, GameTier
from shop_bot.db.models.room import StarMove
from shop_bot.db.models.shop import User
from shop_bot.repos.uow import Uow
from shop_bot.services.errors import Notice
from shop_bot.services.game_discount import grant
from shop_bot.services.games import chests, first_paid, journal, sale, sapper, stoploss
from shop_bot.services.games.award import give_videos, sold_out
from shop_bot.services.games.daily import day_of
from shop_bot.services.games.hold import HOLD_TIMEOUT
from shop_bot.services.games.limits import Moment, play_odds
from shop_bot.services.games.policy import BOUGHT, Odds
from shop_bot.services.games.pool import Pool, load_pool
from shop_bot.services.games.prize import prize_value_cents
from shop_bot.services.games.roll import animation, pick_prize
from shop_bot.services.games.scenarios import Scripted, played, scripted
from shop_bot.services.games.spend import NO_STARS, NO_TRIES, NoStars, NoTries, source_of
from shop_bot.services.games.streak import Gift, columns, gift_for
from shop_bot.services.games.streak import give as give_streak
from shop_bot.services.i18n import t
from shop_bot.services.locks import buy_lock

_RNG = secrets.SystemRandom()


@dataclass(frozen=True)
class PlayResult:
    play_id: int
    order_id: int | None  # None: no videos were sent (an empty prize or a try)
    videos: int
    tries: int  # tries the prize added to the player's won tries
    price_cents: int  # the prize at the price of «🎬 Купить видео»
    free: bool
    params: dict[str, Any]
    prize_id: int | None
    streak: int = 0  # bonus tries the daily streak gave with this play
    discount: int = 0  # the percent off regular videos the prize gave; 0: none
    replayed: bool = field(
        default=False, compare=False
    )  # the request had been played already: nothing new happened
    # The play ended the newbie's scenario with the offer: it goes to the chat after the video.
    offer: bool = field(default=False, compare=False)
    # The videos wait for the player's choice to sell or keep them (deck.py).
    held: bool = field(default=False, compare=False)
    coupon: bool = False  # the discount came as the 24-hour coupon, not as the chests (sale.py)
    gift: Gift | None = None  # what the daily streak gave with this play, a try too


@dataclass(frozen=True)
class _Draw:
    """What one play gives: the prize and the animation parameters."""

    game: Game
    tier: GameTier
    prize: GamePrize
    params: dict[str, Any]


@dataclass(frozen=True)
class _Spent:
    """The try a play spent: its source, and the day for the day's free try."""

    source: str
    free_day: str | None
    capped: str  # the hidden limits that changed the draw
    at: datetime  # UTC, as created_at is stored
    paid: StarMove | None = None  # the game stars the play cost: its ledger row, ref set at settle
    deck: bool = False  # the videos are held for the player's choice
    drawn: journal.Drawn | None = None  # the odds of this very draw, for the owner's statistics


@dataclass(frozen=True)
class _Request:
    user_id: int
    game_id: int
    tier_id: int | None
    request_id: str
    now: datetime
    tz: tzinfo
    deck: bool = False
    pay: str | None = None
    admin: bool = False
    price: int | None = None


def _unavailable() -> Notice:
    return Notice(t("Игра сейчас недоступна."))


async def result_of(uow: Uow, play: GamePlay) -> PlayResult:
    return PlayResult(
        play.id,
        play.order_id,
        play.videos_count,
        play.tries_count,
        await prize_value_cents(uow, play.videos_count),
        play.free,
        dict(play.result),
        play.prize_id,
        play.streak_tries,
        play.discount_pct,
        coupon=play.coupon,
        gift=Gift(play.streak_gift, play.streak_amount) if play.streak_gift else None,
    )


async def _tier(uow: Uow, tier_id: int | None, user_id: int) -> tuple[GameTier, Pool]:
    """The pool to draw from: every game's (GameRepo.tiers); an asked tier must be it."""
    tiers = await uow.games.tiers(only_enabled=True)
    if tier_id is not None:
        tiers = [tier for tier in tiers if tier.id == tier_id]
        if not tiers:
            raise _unavailable()
    for tier in tiers:
        pool = await load_pool(uow, tier.id, user_id)
        if pool.worth_playing():
            return tier, pool
    raise sold_out() if tiers else _unavailable()


def _draw(
    game: Game, tier: GameTier, pool: Pool, odds: Odds, usual: Odds, rng: random.Random
) -> _Draw:
    """The prize by `odds` (a weight per drawable prize, policy.py). The list itself never changes,
    so the sector index is the same as the players' wheel shows. `usual`: the odds without the
    newbie's scenario, whose prizes may come out of the hats on the way (sapper.py)."""
    try:
        prize = pick_prize(pool.drawable, rng, odds.weights)
    except ValueError:  # every weight 0 and no empty prize: the editor does not allow it
        raise sold_out() from None
    if game.kind == sapper.KIND:
        return _Draw(game, tier, prize, sapper.reveal(pool, prize, usual.weights, rng))
    index = pool.drawable.index(prize)  # the wheel stops on this sector
    params = animation(game.kind, *pool.place(prize), rng, index)
    return _Draw(game, tier, prize, params)


async def play(
    uow: Uow,
    user_id: int,
    game_id: int,
    request_id: str,
    now: datetime,
    rng: random.Random | None = None,
    *,
    tz: tzinfo,
    tier_id: int | None = None,
    deck: bool = False,
    pay: str | None = None,
    admin: bool = False,
    price: int | None = None,
) -> PlayResult:
    """One play: the free try of `now`'s day (shop time in `tz`, the shop's own
    zone: it has no default, so no caller can count the limits' days in UTC), else a won try,
    else a bought one. `tier_id` None: the game's first pool with something to win. A repeated
    `request_id` returns the play it already made. The try is spent and the prize given in one
    transaction; when anything fails neither happens. `deck`: a prize of videos is held for the
    player's choice (deck.py). `pay` "stars": with no try left the play costs game stars.
    `admin`: «Сапёр» is playable before the players get it (sapper.py). `price`: the stars the
    page showed for the play; when it costs more now, PriceChanged and nothing is spent."""
    try:
        await uow.video_starter.lock(user_id)
        async with buy_lock:
            result = await _play_locked(
                uow,
                _Request(user_id, game_id, tier_id, request_id, now, tz, deck, pay, admin, price),
                rng or _RNG,
            )
            if result.replayed:
                await uow.commit()
            return result
    except BaseException:  # Includes validation and cancellation: never leave a writer lock open.
        await uow.rollback()
        raise


async def _play_locked(uow: Uow, request: _Request, rng: random.Random) -> PlayResult:
    known = await uow.games.play_by_request(request.request_id)
    if known is not None:
        if known.user_id != request.user_id:
            raise _unavailable()
        return replace(await result_of(uow, known), replayed=True)
    game = await uow.games.game(request.game_id)
    user = await uow.users.get(request.user_id)
    if game is None or user is None or not await sapper.playable(uow, game, request.admin):
        raise _unavailable()
    await uow.refresh(user)
    tier, pool = await _tier(uow, request.tier_id, request.user_id)
    day = day_of(request.now)
    free = not await uow.games.has_free_play(user.id, day)
    source, stars = await source_of(uow, user, free, request.pay, request.price)
    moment = Moment.of(request.now, request.tz)
    step = await scripted(uow, user.id, source, pool.drawable, moment.utc, rng)
    odds = usual = await play_odds(uow, pool.drawable, user.id, source, moment)
    if step is not None:  # a newbie's scenario: exactly its prize, no hidden limits
        odds = Odds(tuple(int(p is step.prize) for p in pool.drawable))
    elif source == BOUGHT:  # the week's correction and the first plays' boost, each when it is on
        found = await stoploss.bought_weights(uow, pool.drawable, odds.weights, moment.utc)
        odds = Odds(await first_paid.bought_weights(uow, user.id, pool.drawable, found))
    draw = _draw(game, tier, pool, odds, usual, rng)
    paid = None
    if stars:
        paid = await uow.wallet.change(user.id, -stars, "spin")
        if paid is None:
            raise NoStars(t(NO_STARS))
    elif not free and await uow.users.take_try(user.id, source) != source:
        raise NoTries(t(NO_TRIES))
    spent = _Spent(source, day if free else None, ",".join(odds.capped), moment.utc, paid)
    drawn = journal.Drawn(pool.drawable, odds.weights, tier.id, request.admin)
    spent = replace(spent, deck=request.deck, drawn=drawn)
    return await _settle(uow, user, draw, request.request_id, spent, step)


async def _discount(uow: Uow, user: User, row: GamePlay, spent: _Spent) -> None:
    """A discount won: the chests here and now, else, when they cannot be made, the 24-hour
    coupon; the play records which (`coupon`). Never by the request's word (`deck`): a coupon is
    worth more than the chests, it takes its percent off a purchase of up to 50 videos."""
    if not row.coupon and await sale.start(uow, user, row, spent.at):
        return
    row.coupon = True
    await grant(uow, row, row.discount_pct, spent.at)


async def _settle(
    uow: Uow, user: User, draw: _Draw, request_id: str, spent: _Spent, step: Scripted | None
) -> PlayResult:
    """Gives the prize and records the play with the try it spent (and the scenario's step)."""
    trio = await chests.pick(uow, user.id, step, spent.deck, draw.prize)
    hold = spent.at + HOLD_TIMEOUT if spent.deck and draw.prize.videos_count > 0 else None
    order, first_video = await give_videos(
        uow, user, draw.prize.videos_count, step is not None, hold, trio
    )
    gift = await gift_for(uow, user.id, spent.free_day) if spent.free_day else None
    if draw.prize.tries_count > 0:
        await uow.users.add_tries(user.id, draw.prize.tries_count, bonus=spent.source != BOUGHT)
    row = GamePlay(
        user_id=user.id,
        game_id=draw.game.id,
        tier_id=draw.tier.id,
        prize_id=draw.prize.id,
        videos_count=draw.prize.videos_count,
        tries_count=draw.prize.tries_count,
        discount_pct=draw.prize.discount_pct,
        coupon=draw.prize.coupon and draw.prize.discount_pct > 0,
        prize_title=draw.prize.title,  # the name as won: a later edit of the prize keeps it
        prize_titles=dict(draw.prize.titles or {}),
        **columns(gift),
        order_id=order.id if order else None,
        free=spent.free_day is not None,
        source=spent.source,
        day=spent.free_day,
        request_id=request_id,
        result=draw.params,
        capped=spent.capped,
        created_at=spent.at,
        held_at=spent.at if hold is not None else None,
    )
    uow.add(row)
    await uow.flush()
    if spent.paid is not None:
        spent.paid.ref = row.id
    if gift is not None:
        await give_streak(uow, row, gift, spent.at)
    if spent.drawn is not None:
        await journal.played(uow, row, spent.drawn)
    if trio:
        await chests.hold(uow, row)
    if row.discount_pct > 0:
        await _discount(uow, user, row, spent)
    offer = step is not None and await played(uow, step, row, first_video)
    await uow.commit()
    await uow.refresh(user)
    return replace(await result_of(uow, row), offer=offer, held=hold is not None)
