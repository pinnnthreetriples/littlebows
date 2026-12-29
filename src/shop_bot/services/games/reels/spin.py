"""One spin of «Барабаны»: one try, one draw of its own prizes, one transaction.

The tries, the star wallet, the decks, the chests and the `game_plays` journal are the ones every
game shares, so a spin spends like a play (spent.py): the free try of the day first (one for all
the games), then a won one, then a bought one; the same locks, the same refusals, the daily
streak. The draw is its own: the prizes of `reel_prizes` (draw.py), with none of the common pool's
hidden limits or newbies' scenarios. A spin may use a round of gears the player caught, and may
offer a new one (gears.py). What gives the prize is givers.py.

A repeated `request_id` returns the spin it made, as it was drawn (`reel_spins`), and spends
nothing, also while the reels are closed: the answer may have been lost on the way."""

import random
import secrets
from collections.abc import Sequence
from dataclasses import dataclass, field, replace
from datetime import UTC, datetime, tzinfo

from shop_bot.db.models.games import Game, GamePlay
from shop_bot.db.models.reels import EMPTY, KIND, ReelPrize, ReelSpin
from shop_bot.db.models.shop import User
from shop_bot.repos.uow import Uow
from shop_bot.services import suspicion
from shop_bot.services.errors import Notice
from shop_bot.services.games import new_game
from shop_bot.services.games.award import sold_out
from shop_bot.services.games.daily import day_of
from shop_bot.services.games.hold import waiting
from shop_bot.services.games.reels import gears
from shop_bot.services.games.reels.draw import drawable, open_weights
from shop_bot.services.games.reels.gears import Catch, Drawn
from shop_bot.services.games.reels.givers import GIVERS, Win
from shop_bot.services.games.reels.grid import grid
from shop_bot.services.games.reels.shut import COUPON_MIN, Shut, shut_now
from shop_bot.services.games.reels.snapshot import config_of
from shop_bot.services.games.reels.spent import Spent, choose, take
from shop_bot.services.games.reels.terms import SWITCH
from shop_bot.services.games.streak import Gift, columns, coupon_of, gift_for
from shop_bot.services.games.streak import give as give_streak
from shop_bot.services.i18n import t
from shop_bot.services.locks import buy_lock
from shop_bot.services.video_starter import capacity

_RNG = secrets.SystemRandom()


@dataclass(frozen=True)
class SpinResult:
    play_id: int
    kind: str
    amount: int
    grid: list[list[str]]
    source: str
    streak: int  # bonus tries the daily streak gave with this spin
    held: bool  # the videos wait for the player's choice (deck.py)
    replayed: bool = field(default=False, compare=False)  # a repeat: nothing new happened


@dataclass(frozen=True)
class _Request:
    user_id: int
    request_id: str
    now: datetime  # naive shop time in `tz`
    tz: tzinfo
    admin: bool
    catch: Catch | None
    chests: bool

    @property
    def utc(self) -> datetime:
        return self.now.replace(tzinfo=self.tz).astimezone(UTC).replace(tzinfo=None)


@dataclass(frozen=True)
class _Draw:
    """What a spin will be recorded with: its prize, the prizes it could not draw and the
    settings it was made by (ReelSpin's columns of the same names)."""

    drawn: Drawn
    shut: Shut
    config_id: int


class NothingToWin(Notice):
    """No prize can be drawn now, or for a bought try only an empty one, or the prize that all the
    gears promise cannot be given."""


class ReelsOff(Notice):
    """«Барабаны» are closed to this player: nothing is spent (the page gets error "reels_off")."""


def _unavailable() -> str:
    return t("Игра сейчас недоступна.")


async def playable(uow: Uow, is_admin: bool) -> bool:
    """Admins always; the players once both the games for all and «Барабаны» are switched on."""
    settings = await uow.settings.many((new_game.SWITCH, SWITCH))
    return all(new_game.opened(is_admin, switch) for switch in settings.values())


async def spin(
    uow: Uow,
    user_id: int,
    request_id: str,
    now: datetime,
    rng: random.Random | None = None,
    *,
    tz: tzinfo,
    admin: bool = False,
    catch: Catch | None = None,
    chests: bool = False,
) -> SpinResult:
    """One spin at `now` (naive shop time in `tz`); `catch`: the round of gears it uses; `chests`: the
    page shows a win of one video as three chests (givers.py). The try is
    spent and the prize given in one transaction; when anything fails neither happens."""
    request = _Request(user_id, request_id, now, tz, admin, catch, chests)
    try:
        await uow.video_starter.lock(user_id)
        async with buy_lock:
            result = await _spin_locked(uow, request, rng or _RNG)
            await uow.commit()
            return result
    except BaseException:  # Includes validation and cancellation: never leave a writer lock open.
        await uow.rollback()
        raise


def _draw(
    prizes: Sequence[ReelPrize],
    weights: Sequence[int],
    caught: int,
    shut: Shut,
    rng: random.Random,
) -> Drawn | None:
    """Draws a prize with gears. When an active coupon closed coupon/discount and left no small
    prize open for caught == ALL, falls back to any open non-empty prize (preferring non-big),
    or empty if every win is closed, instead of deadlocking the round with NothingToWin."""
    drawn = gears.draw(prizes, weights, caught, rng)
    if drawn is not None or caught < gears.ALL or not shut.coupon:
        return drawn
    non_big = [
        w if p.kind != EMPTY and not shut.rules.big(p.kind, p.amount) else 0
        for p, w in zip(prizes, weights, strict=True)
    ]
    if any(non_big):
        return Drawn(rng.choices(prizes, non_big)[0], True)
    non_empty = [w if p.kind != EMPTY else 0 for p, w in zip(prizes, weights, strict=True)]
    if any(non_empty):
        return Drawn(rng.choices(prizes, non_empty)[0], True)
    return Drawn(rng.choices(prizes, weights)[0], False)


async def _spin_locked(uow: Uow, request: _Request, rng: random.Random) -> SpinResult:
    known = await uow.games.play_by_request(request.request_id)
    if known is not None:
        return await _replay(uow, known, request)
    game, user = await _open(uow, request)
    await gears.check(uow, user.id, request.catch)
    prizes, gone = await _prizes(uow, user.id)
    spent = await choose(uow, user, day_of(request.now))
    gift = await gift_for(uow, user.id, spent.free_day) if spent.free_day else None
    shut = await shut_now(
        uow,
        prizes,
        gone,
        user.id,
        spent.source,
        request.now,
        request.tz,
        extra_coupon=coupon_of(gift) >= COUPON_MIN,
    )
    weights = open_weights(prizes, spent.source, gone=gone, held=shut.held)
    caught = request.catch.count if request.catch else 0
    drawn = _draw(prizes, weights, caught, shut, rng) if weights else None
    if drawn is None:
        raise NothingToWin(str(sold_out()))  # nothing is spent yet, and the round stays
    draw = _Draw(drawn, shut, await config_of(uow, prizes))
    spent = await take(uow, user, spent)
    return await _settle(uow, user, game, request, spent, draw, gift, rng)


async def _replay(uow: Uow, play: GamePlay, request: _Request) -> SpinResult:
    """The spin the request made already; another user's, or another game's play, is refused."""
    made, user = await uow.reels.spins.of_play(play.id), await uow.users.get(request.user_id)
    if play.user_id != request.user_id:
        suspicion.record(suspicion.FOREIGN, request.user_id)
        raise Notice(_unavailable())
    if made is None or user is None:
        raise Notice(_unavailable())
    await uow.refresh(user)  # the answer has the balances as they are now
    return replace(_result(play, made, request.utc), replayed=True)


async def _open(uow: Uow, request: _Request) -> tuple[Game, User]:
    game = await uow.games.game_by_kind(KIND)
    user = await uow.users.get(request.user_id)
    if game is None or user is None or not await playable(uow, request.admin):
        raise ReelsOff(_unavailable())
    await uow.refresh(user)
    return game, user


async def _prizes(uow: Uow, user_id: int) -> tuple[list[ReelPrize], list[ReelPrize]]:
    """All the prizes, and those of them that cannot be honoured now (the archive cannot pay
    them, nobody gives them)."""
    prizes = await uow.reels.prizes.all()
    if not prizes:
        raise ReelsOff(_unavailable())
    videos = {kind for kind, giver in GIVERS.items() if giver.videos}
    found = drawable(prizes, await capacity(uow, user_id), GIVERS.keys(), videos)
    return prizes, [prize for prize in prizes if prize not in found]


async def _journal(
    uow: Uow, user: User, game: Game, request: _Request, spent: Spent, gift: Gift | None
) -> GamePlay:
    """The spin's row of `game_plays`; the giver fills in what was won."""
    row = GamePlay(
        user_id=user.id,
        game_id=game.id,
        tier_id=None,
        prize_id=None,  # that column means `game_prizes`; the prize is on the ReelSpin
        free=spent.free_day is not None,
        source=spent.source,
        day=spent.free_day,
        request_id=request.request_id,
        result={},
        created_at=request.utc,
        **columns(gift),
    )
    uow.add(row)
    await uow.flush()
    if spent.paid is not None:
        spent.paid.ref = row.id
    if gift is not None:
        await give_streak(uow, row, gift, request.utc)
    return row


async def _settle(
    uow: Uow,
    user: User,
    game: Game,
    request: _Request,
    spent: Spent,
    draw: _Draw,
    gift: Gift | None,
    rng: random.Random,
) -> SpinResult:
    """Records the spin, gives its prize and decides whether gears fly out after it."""
    held = user.tries_balance  # its own is taken; the day's gift and the prize are still to come
    row = await _journal(uow, user, game, request, spent, gift)
    prize, catch = draw.drawn.prize, request.catch
    symbol = None if prize.kind == EMPTY else prize.symbol  # no line is ever shown for no win
    made = ReelSpin(
        play_id=row.id,
        user_id=user.id,
        source=spent.source,
        prize_id=prize.id,
        kind=prize.kind,
        amount=prize.amount,
        **await spent.price(uow, user.id),
        admin=request.admin,
        config_id=draw.config_id,
        shut=draw.shut.reasons(spent.source),
        round_of=catch.round if catch else None,
        gears=catch.count if catch else 0,
        added=draw.drawn.added,
        grid=grid(symbol, prize.length, prize.rows, rng),
        created_at=request.utc,
    )
    uow.add(made)
    await uow.flush()
    if prize.kind != EMPTY:
        won = Win(uow, user, row, prize.amount, request.utc, request.chests)
        await GIVERS[prize.kind].give(won)
    made.offers = await gears.offer(uow, made, draw.shut.rules, held)
    await uow.flush()
    return _result(row, made, request.utc)


def _result(play: GamePlay, made: ReelSpin, now: datetime) -> SpinResult:
    return SpinResult(
        play.id,
        made.kind,
        made.amount,
        [list(line) for line in made.grid],
        play.source,
        play.streak_tries,
        waiting(play, now),
    )
