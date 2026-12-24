"""One spin of «Барабаны»: one try, one draw of its own prizes, one transaction.

The tries, the star wallet, the decks, the chests and the `game_plays` journal are the ones every
game shares, so a spin spends like a play (play.py): the free try of the day first (one for all
the games), then a won one, then a bought one, or game stars; the same locks, the same refusals,
the daily streak. The draw is its own: the prizes of `reel_prizes` (draw.py), with none of the
common pool's hidden limits or newbies' scenarios. What gives the prize is givers.py.

A repeated `request_id` returns the spin it made, as it was drawn (`reel_spins`), and spends
nothing."""

import random
import secrets
from dataclasses import dataclass, field, replace
from datetime import UTC, datetime, tzinfo
from typing import Any

from shop_bot.db.models.games import Game, GamePlay
from shop_bot.db.models.reels import KIND, ReelPrize, ReelSpin
from shop_bot.db.models.room import StarMove
from shop_bot.db.models.shop import User
from shop_bot.repos.uow import Uow
from shop_bot.services.errors import Notice
from shop_bot.services.games import new_game
from shop_bot.services.games.award import sold_out
from shop_bot.services.games.daily import day_of
from shop_bot.services.games.hold import waiting
from shop_bot.services.games.policy import BOUGHT
from shop_bot.services.games.reels.draw import EMPTY, drawable, pick
from shop_bot.services.games.reels.givers import GIVERS, Win
from shop_bot.services.games.reels.grid import grid
from shop_bot.services.games.reels.shut import Shut, shut_now
from shop_bot.services.games.reels.snapshot import config_of
from shop_bot.services.games.reels.terms import SWITCH
from shop_bot.services.games.spend import NO_STARS, NO_TRIES, NoStars, NoTries, source_of
from shop_bot.services.games.streak import columns, gift_for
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
    replayed: bool = field(
        default=False, compare=False
    )  # the request had been spun already: nothing new happened


@dataclass(frozen=True)
class _Request:
    user_id: int
    request_id: str
    now: datetime  # naive shop time in `tz`
    tz: tzinfo
    pay: str | None
    price: int | None
    admin: bool

    @property
    def utc(self) -> datetime:
        return self.now.replace(tzinfo=self.tz).astimezone(UTC).replace(tzinfo=None)


@dataclass(frozen=True)
class _Spent:
    """The try a spin takes: its source, the day for the day's free try, the stars it costs and,
    once taken, their ledger row. `spent_before` is what the player had spent in the games before
    a bought try was taken: what the spin really cost is what it adds to that."""

    source: str
    free_day: str | None
    stars: int = 0
    paid: StarMove | None = None
    spent_before: int = 0


class NothingToWin(Notice):
    """No prize can be drawn now, or for a bought try only an empty one."""


def _unavailable() -> Notice:
    return Notice(t("Игра сейчас недоступна."))


async def playable(uow: Uow, is_admin: bool) -> bool:
    """Admins always; the players once both the games for all and «Барабаны» are switched on."""
    if is_admin:
        return True
    switches = (new_game.SWITCH, SWITCH)
    settings = await uow.settings.many(switches)
    return all(settings[key] == "1" for key in switches)


async def spin(
    uow: Uow,
    user_id: int,
    request_id: str,
    now: datetime,
    rng: random.Random | None = None,
    *,
    tz: tzinfo,
    pay: str | None = None,
    price: int | None = None,
    admin: bool = False,
) -> SpinResult:
    """One spin at `now` (naive shop time in `tz`). `pay` "stars": with no try left it costs game
    stars; `price`: what the page showed, a spin that costs more now is refused. The try is spent
    and the prize given in one transaction; when anything fails neither happens."""
    request = _Request(user_id, request_id, now, tz, pay, price, admin)
    try:
        await uow.video_starter.lock(user_id)
        async with buy_lock:
            result = await _spin_locked(uow, request, rng or _RNG)
            await uow.commit()
            return result
    except BaseException:  # Includes validation and cancellation: never leave a writer lock open.
        await uow.rollback()
        raise


async def _spin_locked(uow: Uow, request: _Request, rng: random.Random) -> SpinResult:
    known = await uow.games.play_by_request(request.request_id)
    if known is not None:
        return await _replay(uow, known, request)
    game, user = await _open(uow, request)
    prizes, gone = await _prizes(uow, user.id)
    spent = await _source(uow, user, request)
    shut = await shut_now(uow, prizes, gone, user.id, spent.source, request.now, request.tz)
    prize = pick(prizes, spent.source, rng, gone=gone, held=shut.held)
    if prize is None:
        raise NothingToWin(str(sold_out()))  # nothing is spent yet
    terms = await _terms(uow, prizes, shut, spent.source)
    spent = await _spend(uow, user, spent)
    return await _settle(uow, user, game, prize, request, spent, terms, rng)


async def _replay(uow: Uow, play: GamePlay, request: _Request) -> SpinResult:
    """The spin the request made already; another user's, or another game's play, is refused."""
    made = await uow.reels.spins.of_play(play.id)
    if play.user_id != request.user_id or made is None:
        raise _unavailable()
    return replace(_result(play, made, request.utc), replayed=True)


async def _open(uow: Uow, request: _Request) -> tuple[Game, User]:
    game = await uow.games.game_by_kind(KIND)
    user = await uow.users.get(request.user_id)
    if game is None or user is None or not await playable(uow, request.admin):
        raise _unavailable()
    await uow.refresh(user)
    return game, user


async def _prizes(uow: Uow, user_id: int) -> tuple[list[ReelPrize], list[ReelPrize]]:
    """All the prizes, and those of them that cannot be honoured now (the archive cannot pay
    them, nobody gives them)."""
    prizes = await uow.reels.prizes.all()
    if not prizes:
        raise _unavailable()
    videos = {kind for kind, giver in GIVERS.items() if giver.videos}
    found = drawable(prizes, await capacity(uow, user_id), GIVERS.keys(), videos)
    return prizes, [prize for prize in prizes if prize not in found]


async def _terms(uow: Uow, prizes: list[ReelPrize], shut: Shut, source: str) -> dict[str, Any]:
    """What the spin was made by, for the statistics (ReelSpin's columns)."""
    return {
        "config_id": await config_of(uow, prizes),
        "shut": shut.reasons(source),
        "fund": shut.fund,
    }


async def _source(uow: Uow, user: User, request: _Request) -> _Spent:
    """Which try the spin will take; refuses when there is none. Nothing is taken yet."""
    day = day_of(request.now)
    free = not await uow.games.has_free_play(user.id, day)
    source, stars = await source_of(uow, user, free, request.pay, request.price)
    before = await uow.gifts.spent(user.id) if source == BOUGHT else 0
    return _Spent(source, day if free else None, stars, spent_before=before)


async def _spend(uow: Uow, user: User, spent: _Spent) -> _Spent:
    """Takes the try, or the stars it costs; the free try is taken by the play's `day`."""
    if spent.stars:
        paid = await uow.wallet.change(user.id, -spent.stars, "spin", told=False)
        if paid is None:
            raise NoStars(t(NO_STARS))
        return replace(spent, paid=paid)
    if spent.free_day is None and await uow.users.take_try(user.id, spent.source) != spent.source:
        raise NoTries(t(NO_TRIES))
    return spent


async def _journal(uow: Uow, user: User, game: Game, request: _Request, spent: _Spent) -> GamePlay:
    """The spin's row of `game_plays`; the giver fills in what was won."""
    # before the row is added: the streak counts the days that had a free play already
    gift = await gift_for(uow, user.id, spent.free_day) if spent.free_day else None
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
    prize: ReelPrize,
    request: _Request,
    spent: _Spent,
    terms: dict[str, Any],
    rng: random.Random,
) -> SpinResult:
    """Records the spin and gives its prize."""
    row = await _journal(uow, user, game, request, spent)
    symbol = None if prize.kind == EMPTY else prize.symbol  # no line is ever shown for no win
    # the play is flushed and its stars paid, so both are in the player's spending by now
    cost = await uow.gifts.spent(user.id) - spent.spent_before if spent.source == BOUGHT else 0
    made = ReelSpin(
        play_id=row.id,
        user_id=user.id,
        prize_id=prize.id,
        kind=prize.kind,
        amount=prize.amount,
        cost=cost,
        admin=request.admin,
        **terms,
        grid=grid(symbol, prize.length, prize.rows, rng),
        created_at=request.utc,
    )
    uow.add(made)
    await uow.flush()
    if prize.kind != EMPTY:
        await GIVERS[prize.kind].give(Win(uow, user, row, prize.amount, request.utc))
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
