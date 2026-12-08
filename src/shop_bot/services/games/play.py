"""One play of a game: the server draws the prize and gives the videos (or a try, or a discount).

A play uses the game's free try of the day first (one per game per shop day, see daily.py); with
that spent it takes a won try (`users.bonus_tries`, any game), then a bought one
(`users.game_tries`). With none it raises NoTries and nothing happens. The play records which it
spent (`source`). A free play is told apart by its `day`: the unique index lets a user have one
per game per day, so a double tap or a second tab cannot take two. A prize that is a try is added
to `users.bonus_tries` in the same transaction: no order, no message in the chat. The day's first
free play may also give the daily streak's bonus try (streak.py), in the same transaction too.
A prize that is a discount gives the player its personal code there as well (game_discount.py).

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
from shop_bot.db.models.shop import Order, User
from shop_bot.repos.uow import Uow
from shop_bot.services.errors import Notice
from shop_bot.services.game_discount import grant
from shop_bot.services.games.daily import day_of
from shop_bot.services.games.limits import Moment, play_odds
from shop_bot.services.games.policy import Odds
from shop_bot.services.games.pool import Pool, load_pool
from shop_bot.services.games.prize import prize_value_cents
from shop_bot.services.games.reveal import deadline
from shop_bot.services.games.roll import animation, pick_prize
from shop_bot.services.games.scenarios import Scripted, played, scripted
from shop_bot.services.games.streak import award
from shop_bot.services.i18n import mark, t
from shop_bot.services.locks import buy_lock
from shop_bot.services.video_starter import pick, pick_gift
from shop_bot.services.videos import order_name

_RNG = secrets.SystemRandom()
SOURCE = "game"
NO_TRIES = mark("Попытки закончились. Бесплатная обновится в 00:00 по Москве — или купите ещё.")


class NoTries(Notice):
    """The free try of this game is spent today and no bought try is left: the Mini App offers
    to buy some (it gets error "no_tries")."""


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


@dataclass(frozen=True)
class _Request:
    user_id: int
    game_id: int
    tier_id: int | None
    request_id: str
    now: datetime
    tz: tzinfo


def _unavailable() -> Notice:
    return Notice(t("Игра сейчас недоступна."))


def _sold_out() -> Notice:
    return Notice(t("Призы закончились. Загляните позже."))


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
    )


async def _tier(uow: Uow, game: Game, tier_id: int | None, user_id: int) -> tuple[GameTier, Pool]:
    """The pool to draw from: the asked tier, else the game's first one with something to win."""
    if tier_id is None:
        tiers = await uow.games.tiers(game.id, only_enabled=True)
    else:
        tier = await uow.games.tier(tier_id)
        if tier is None or tier.game_id != game.id or not tier.enabled:
            raise _unavailable()
        tiers = [tier]
    for tier in tiers:
        pool = await load_pool(uow, tier.id, user_id)
        if pool.worth_playing():
            return tier, pool
    raise _sold_out() if tiers else _unavailable()


def _draw(
    game: Game, tier: GameTier, pool: Pool, weights: tuple[int, ...], rng: random.Random
) -> _Draw:
    """The prize by `weights` (one per drawable prize, policy.py). The list itself never changes,
    so the sector index is the same as the players' wheel shows."""
    try:
        prize = pick_prize(pool.drawable, rng, weights)
    except ValueError:  # every weight 0 and no empty prize: the editor does not allow it
        raise _sold_out() from None
    index = pool.drawable.index(prize)  # the wheel stops on this sector
    params = animation(game.kind, *pool.place(prize), rng, index)
    return _Draw(game, tier, prize, params)


def _source(user: User, free: bool) -> str:
    """The try this play will spend: the day's free one, a won one, else a bought one."""
    if free:
        return "free"
    if (user.bonus_tries or 0) > 0:
        return "bonus"
    if (user.game_tries or 0) > 0:
        return "bought"
    raise NoTries(t(NO_TRIES))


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
) -> PlayResult:
    """One play: the free try of the game for `now`'s day (shop time in `tz`, the shop's own
    zone: it has no default, so no caller can count the limits' days in UTC), else a won try,
    else a bought one. `tier_id` None: the game's first pool with something to win. A repeated
    `request_id` returns the play it already made. The try is spent and the prize given in one
    transaction; when anything fails neither happens."""
    try:
        await uow.video_starter.lock(user_id)
        async with buy_lock:
            result = await _play_locked(
                uow, _Request(user_id, game_id, tier_id, request_id, now, tz), rng or _RNG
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
    if game is None or not game.enabled or user is None:
        raise _unavailable()
    await uow.refresh(user)
    tier, pool = await _tier(uow, game, request.tier_id, request.user_id)
    day = day_of(request.now)
    free = not await uow.games.has_free_play(user.id, game.id, day)
    source = _source(user, free)
    moment = Moment.of(request.now, request.tz)
    step = await scripted(uow, user.id, source, pool.drawable, moment.utc, rng)
    if step is not None:  # a newbie's scenario: exactly its prize, no hidden limits
        odds = Odds(tuple(int(p is step.prize) for p in pool.drawable))
    else:
        odds = await play_odds(uow, pool.drawable, user.id, source, moment)
    draw = _draw(game, tier, pool, odds.weights, rng)
    if not free and await uow.users.take_try(user.id, source) != source:
        raise NoTries(t(NO_TRIES))
    spent = _Spent(source, day if free else None, ",".join(odds.capped), moment.utc)
    return await _settle(uow, user, draw, request.request_id, spent, step)


async def _give_videos(
    uow: Uow, user: User, videos: int, gift: bool = False
) -> tuple[Order | None, int | None]:
    """The order with the videos the player gets (None for an empty prize) and its first video. A
    `gift` (the scenario's video) starts with a 🎁 video of the beginners' archive (pick_gift)."""
    if videos <= 0:
        return None, None
    links = await (pick_gift(uow, user.id, videos) if gift else pick(uow, user.id, videos))
    if len(links) < videos:
        raise _sold_out()
    order = await uow.orders.add(
        Order(
            user_id=user.id,
            product_name=order_name(videos),
            price_cents=0,
            discount_cents=0,
            total_cents=0,
            status="delivered",
            content="\n".join(link.url for link in links),
            source=SOURCE,
        )
    )
    await uow.videos.issue(user.id, order.id, links)
    await uow.deliveries.enqueue(order, not_before=deadline())
    return order, links[0].id


async def _settle(
    uow: Uow, user: User, draw: _Draw, request_id: str, spent: _Spent, step: Scripted | None
) -> PlayResult:
    """Gives the prize and records the play with the try it spent (and the scenario's step)."""
    order, first_video = await _give_videos(uow, user, draw.prize.videos_count, step is not None)
    streak = await award(uow, user.id, spent.free_day) if spent.free_day else 0
    if draw.prize.tries_count > 0:
        await uow.users.add_tries(user.id, draw.prize.tries_count, bonus=True)
    row = GamePlay(
        user_id=user.id,
        game_id=draw.game.id,
        tier_id=draw.tier.id,
        prize_id=draw.prize.id,
        videos_count=draw.prize.videos_count,
        tries_count=draw.prize.tries_count,
        discount_pct=draw.prize.discount_pct,
        prize_title=draw.prize.title,  # the name as won: a later edit of the prize keeps it
        prize_titles=dict(draw.prize.titles or {}),
        streak_tries=streak,
        order_id=order.id if order else None,
        free=spent.free_day is not None,
        source=spent.source,
        day=spent.free_day,
        request_id=request_id,
        result=draw.params,
        capped=spent.capped,
        created_at=spent.at,
    )
    uow.add(row)
    await uow.flush()
    if row.discount_pct > 0:
        await grant(uow, row, row.discount_pct, spent.at)
    offer = step is not None and await played(uow, step, row, first_video)
    await uow.commit()
    await uow.refresh(user)
    return replace(await result_of(uow, row), offer=offer)
