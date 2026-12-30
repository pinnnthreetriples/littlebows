"""What the games Mini App shows: the games with their prizes and chances, the player's free tries
and bought ones, the reminder switch and a play's result.

The bodies are described in shapes/ (state.py ServerState, play.py Play), as they are while the new game
is open to the player (new_game.is_open). While it is closed the state has no `sectors` in a tier and none
of the fields `_new_game_json` adds, nor the three `reels…` and the day's free try beside the games, but
recent_wins[]: who, product_name (the open game has wins_feed)."""

from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import Any

from shop_bot.db.models.games import Game, GamePlay, GamePrize, GameTier
from shop_bot.db.models.shop import User
from shop_bot.repos.settings import int_of
from shop_bot.repos.uow import Uow
from shop_bot.services.game_discount import streak_coupon_ends
from shop_bot.services.games import gifts, sapper, tries, tries_for_stars, wallet
from shop_bot.services.games import new_game as switch
from shop_bot.services.games.chests import chests_json
from shop_bot.services.games.daily import day_of, free_json
from shop_bot.services.games.deck import cards_json
from shop_bot.services.games.hold import HOLD_TIMEOUT, waiting
from shop_bot.services.games.play import PlayResult, result_of
from shop_bot.services.games.pool import Pool, pool_of
from shop_bot.services.games.prize import label_of, prize_name, prize_value_stars
from shop_bot.services.games.reels.terms import SWITCH as REELS
from shop_bot.services.games.reels.view import reels_json, waits
from shop_bot.services.games.roll import gems
from shop_bot.services.games.room import room_json
from shop_bot.services.games.sale import sale_json
from shop_bot.services.games.shapes.state import PrizeLook
from shop_bot.services.games.streak import COUPON_GIFT, days_of, gift_json
from shop_bot.services.games.tries import terms_for
from shop_bot.services.games.wins_feed import wins_feed
from shop_bot.services.games.withdraw import withdraw_json
from shop_bot.services.games.won import prize_of, sector_index
from shop_bot.services.i18n import mark, t
from shop_bot.services.identity import shown_name
from shop_bot.services.lifetime import utc_now
from shop_bot.services.video_starter import capacity

RECENT_WINS = 20
SETTLED = 10
# A play the page may not have shown (the connection dropped) is offered again only this long;
# an older one was shown or is not worth a pop-up on entry.
REPLAY_WINDOW = timedelta(minutes=10)
# The shipped names of the games and of their pool: shown in the player's language; a name the
# owner has changed is shown as he wrote it.
DEFAULT_NAMES = (mark("Колесо удачи"), mark("Сапёр"), mark("Призы"))


SETTINGS = (
    "video_price_cents",
    "game_try_price_cents",
    "game_try_price_stars",
    "luck_reminder_enabled",
    wallet.PACKS_KEY,
    wallet.TOPUP_KEY,
    tries_for_stars.SWITCH,
    *gifts.SETTINGS,
    *sapper.SWITCHES,  # with the new game's
    REELS,
)


@dataclass(frozen=True)
class _Day:
    """What one state request shares: today's free try (daily.free_json), the videos the archive can
    give him and the price of a video (read once, not per prize)."""

    free: dict[str, Any]
    stock: int
    video_cents: int
    new_game: bool  # the new game is open to the player: its fields are added


def _prize_json(prize: GamePrize, pool: Pool, video_cents: int, chance: float) -> PrizeLook:
    return {
        "videos": prize.videos_count,
        "tries": prize.tries_count,
        "discount": prize.discount_pct,
        "coupon": bool(prize.discount_pct and prize.coupon),
        "name": label_of(prize),
        "price_cents": prize.videos_count * video_cents,  # as prize.prize_value_cents
        "chance": chance,
        "rarity": gems(*pool.place(prize)),
    }


def _tier_json(tier: GameTier, pool: Pool, video_cents: int, new_game: bool) -> dict[str, Any]:
    total = sum(max(p.weight, 0) for p in pool.drawable)
    chances = {p.id: max(p.weight, 0) / total if total else 0.0 for p in pool.drawable}
    prizes = [
        {"id": p.id, **_prize_json(p, pool, video_cents, chances[p.id])} for p in pool.drawable
    ]
    found = {"id": tier.id, "level": tier.level, "title": t(tier.title), "prizes": prizes}
    if not new_game:
        return found
    found["sectors"] = [
        {
            "index": index,
            **_prize_json(group[0], pool, video_cents, sum(chances.get(p.id, 0.0) for p in group)),
            "prize_ids": [p.id for p in group],
        }
        for index, group in enumerate(pool.sectors())
    ]
    return found


def _game_json(
    game: Game,
    tiers_of: dict[int, list[GameTier]],
    prizes_of: dict[int, list[GamePrize]],
    day: _Day,
) -> dict[str, Any]:
    tiers = []
    for tier in tiers_of[game.id]:
        pool = pool_of(prizes_of[tier.id], day.stock)
        if pool.worth_playing():  # a tier with nothing to win is not offered
            tiers.append(_tier_json(tier, pool, day.video_cents, day.new_game))
    return {
        "id": game.id,
        "kind": game.kind,
        "title": t(game.title),
        **day.free,
        "tiers": tiers,
    }


def mask(first_name: str) -> str:
    return f"{first_name.strip()[:1] or 'И'}***"


async def _new_game_json(
    uow: Uow, user: User | None, user_id: int, spin_price: int, cfg: dict[str, str]
) -> dict[str, Any]:
    """The state's fields of the new game (the room, the star wallet)."""
    stars, out = (user.game_stars, user.game_stars_out) if user else (0, 0)
    return {
        "name": shown_name(user.first_name) if user else "",
        "keys": user.game_keys if user else 0,
        "stars": stars,
        "wallet": {"play": stars - out, "out": out},
        "won_total": await uow.wallet.won_total(user_id),
        "room": await room_json(uow),
        "spin_price": spin_price,
        "topup": wallet.topup_json(cfg),
        "wins_feed": await wins_feed(uow),
        "withdraw": await withdraw_json(uow, user, utc_now()),
        "gifts": await gifts.gifts_json(uow, user_id, cfg),
        "settled": await uow.invoices.settled(user_id, (tries.KEY, wallet.KEY), SETTLED),
    }


async def state(uow: Uow, user_id: int, now: datetime, is_admin: bool = False) -> dict[str, Any]:
    """The body of GET /api/state; the new game's fields only while it is open to the player
    (new_game.py: the owner's switch, or `is_admin`)."""
    cfg = await uow.settings.many(SETTINGS)  # read once, not by every prize and price
    new_game = switch.opened(is_admin, cfg[switch.SWITCH])
    day = _Day(
        free_json(await uow.games.has_free_play(user_id, day_of(now)), now),
        await capacity(uow, user_id),
        int_of("video_price_cents", cfg["video_price_cents"]),  # as prize_value_cents(uow, 1)
        new_game,
    )
    # The games, their tiers and prizes: three queries however many there are.
    listed = [g for g in await uow.games.games() if sapper.available(g, is_admin, cfg)]
    tiers_of = await uow.games.tiers_of([g.id for g in listed], only_enabled=True)
    prizes_of = await uow.games.prizes_of([t.id for ts in tiers_of.values() for t in ts])
    games = [_game_json(g, tiers_of, prizes_of, day) for g in listed]
    user = await uow.users.get(user_id)
    prices = (
        int_of("game_try_price_cents", cfg["game_try_price_cents"]),
        int_of("game_try_price_stars", cfg["game_try_price_stars"]),
    )
    body = {
        "games": games,
        "tries": {
            "balance": user.tries_balance if user else 0,
            **await terms_for(uow, user_id, *prices),
            "account": tries_for_stars.his_own(user_id) and cfg[tries_for_stars.SWITCH] == "1",
        },
        "reminder": {
            "on": bool(user and user.luck_reminder),
            "enabled": cfg["luck_reminder_enabled"] == "1",
        },
    }
    if new_game:
        body |= await _new_game_json(uow, user, user_id, prices[1], cfg)
        body |= day.free
        body["reels"] = switch.opened(is_admin, cfg[REELS])
        body["reels_preview"] = is_admin and cfg[REELS] != "1"
        body["reels_waits"] = bool(await waits(uow, user_id, utc_now()))  # closed or not
    else:
        wins = await uow.games.recent_wins(RECENT_WINS)
        body["recent_wins"] = [{"who": mask(who), "product_name": prize_name(n)} for who, n in wins]
    return body


async def _held_json(uow: Uow, play: GamePlay, now: datetime) -> dict[str, Any]:
    chest = await uow.chests.of_play(play.id)
    if chest is not None:  # the newbie's chests: what they hold stays unknown to the page
        return {"held": True, "chests": await chests_json(uow, chest, play, now)}
    return {"held": True, "cards": await cards_json(uow, play)}


async def _streak_gift_json(
    uow: Uow, play: GamePlay, result: PlayResult, now: datetime
) -> dict[str, Any] | None:
    if result.gift is not None and result.gift.kind == COUPON_GIFT:
        ends = await streak_coupon_ends(uow, play, now)
        return gift_json(result.gift, play.created_at, now, ends_at=ends, resolved=True)
    return gift_json(result.gift, play.created_at, now)


async def play_json(
    uow: Uow, result: PlayResult, now: datetime | None = None, new_game: bool = False
) -> dict[str, Any]:
    """The API body of a play; the same for the play itself and for every replay of it. Only while
    the new game is open to the player (`new_game`) it adds `sector`, `stars_balance`, `keys`,
    `gifts_spent` and `price_stars`, and a deck still waiting for the player's choice (`now` is UTC) adds `held`
    and its `cards` — or, for the newbie's chests (chests.py), `chests` (count, price, left) and
    no cards. A discount's chests while they are offered add `sale` (sale.py `sale_json`). A spin of
    «Барабаны» adds `reels`: grid, lines, kind, amount (webapp/api_reels.py)."""
    play = await uow.games.play_by_id(result.play_id)
    if play is None:
        raise LookupError(f"play {result.play_id} is gone")
    name, rarity = await prize_of(uow, play)
    user = await uow.users.get(play.user_id)
    streak_days = await days_of(uow, play.user_id, play.day) if result.gift else 0
    body: dict[str, Any] = {
        "play_id": play.id,
        "prize_id": play.prize_id,
        "order_id": result.order_id,
        "game_id": play.game_id,
        "tier_id": play.tier_id,
        "videos": result.videos,
        "won_tries": result.tries,  # tries the prize added; `tries` is the balance now
        "discount": result.discount,  # the percent off regular videos the prize gave; 0: none
        "coupon": result.coupon,  # the discount came as the 24-hour coupon, not as the chests
        "product_name": name,
        "price_cents": result.price_cents,
        "free": result.free,
        "tries": user.tries_balance if user else 0,
        "rarity": rarity,
        "params": dict(result.params),
        "streak_bonus": result.streak,  # bonus tries the daily streak gave; 0: none
        "streak_days": streak_days,  # the streak that gave them, or its other gift
    }
    if not new_game:
        return body
    now = now or utc_now()
    body["streak_gift"] = await _streak_gift_json(uow, play, result, now)
    body["sector"] = await sector_index(uow, play)  # won.SECTOR_GAMES
    body["stars_balance"], body["keys"] = (user.game_stars, user.game_keys) if user else (0, 0)
    body["gifts_spent"] = await uow.gifts.spent(play.user_id)  # this play too (gifts.py)
    body["price_stars"] = await prize_value_stars(uow, result.videos)  # 0: the page shows dollars
    body |= await reels_json(uow, play)
    body |= await sale_json(uow, play, now)  # a discount's chests while they are offered
    return body | (await _held_json(uow, play, now) if waiting(play, now) else {})


async def last_play_json(
    uow: Uow, user_id: int, now: datetime, new_game: bool = False, reels: bool = False
) -> dict[str, Any] | None:
    """The player's latest play if it is fresh (`now` and `created_at` are UTC), else None. In the
    new game a deck still waiting for the choice is returned however old (it lasts HOLD_TIMEOUT);
    while «Барабаны» are open to him (`reels`) theirs come on their own page instead."""
    since = now - HOLD_TIMEOUT
    play = await uow.games.waiting_play(user_id, since, reels=not reels) if new_game else None
    play = play or await uow.games.last_play(user_id)
    held = new_game and play is not None and waiting(play, now)
    if play is None or (not held and now - play.created_at > REPLAY_WINDOW):
        return None
    return await play_json(uow, await result_of(uow, play), now, new_game)
