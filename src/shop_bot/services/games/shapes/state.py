"""GET /api/state."""

from typing import Literal, NotRequired, TypedDict

from pydantic import with_config

from shop_bot.services.games.shapes import STRICT
from shop_bot.services.games.shapes.account import ServerGifts
from shop_bot.services.games.shapes.offer import ServerOffer
from shop_bot.services.games.shapes.room import ServerWithdraw


@with_config(STRICT)
class PrizeLook(TypedDict):
    """What a prize and a sector of the wheel have in common."""

    videos: int
    tries: int
    """How many tries it adds (then `videos` is 0)."""
    discount: int
    """The percent off regular videos it gives; 0: none."""
    coupon: bool
    """The discount comes as the 24-hour coupon, not as the three chests of the sale
    (services/games/sale.py)."""
    name: str
    """The owner's own name in the player's language, else «Пусто», «N видео» and the like."""
    price_cents: int
    """0 for tries."""
    chance: float
    """0..1."""
    rarity: int
    """0..3."""


@with_config(STRICT)
class ServerPrize(PrizeLook):
    """A prize that can be drawn; its other fields are described in PrizeLook."""

    id: int


@with_config(STRICT)
class ServerSector(PrizeLook):
    """A sector of the wheel: the prizes that give the same. Its `chance` is their sum, its `name` and
    `rarity` the first one's; the fields are described in PrizeLook."""

    index: int
    prize_ids: list[int]
    """Every prize of the tier is in one of the sectors, an undrawable one with chance 0."""


@with_config(STRICT)
class ServerTier(TypedDict):
    id: int
    level: int
    title: str
    prizes: list[ServerPrize]
    """Those that can be drawn; a play's `params.segment` is a place in this list."""
    sectors: list[ServerSector]
    """A play's `sector` is a place in this list."""


@with_config(STRICT)
class ServerGame(TypedDict):
    id: int
    kind: str
    title: str
    free_available: bool
    """One free try a day for all the games."""
    free_resets_in: int
    """Seconds to 00:00 shop time."""
    tiers: list[ServerTier]


@with_config(STRICT)
class ServerPack(TypedDict):
    """A pack of tries at what this player is asked for it."""

    count: int
    cents: int
    stars: int
    was_stars: int
    """What as many single tries cost."""
    wallet_stars: int
    """The price in the stars of the player's account: no code or discount of his takes off it."""


@with_config(STRICT)
class ServerTries(TypedDict):
    balance: int
    """Tries left: won and bought together."""
    price_cents: int
    price_stars: int
    packs: list[ServerPack]
    methods: list[str]
    """The ways to pay with money that are on, in the order the page offers them."""
    account: bool
    """The stars of `wallet` pay for a pack too, at its `wallet_stars`: the first way the page offers
    (services/games/tries_for_stars.py; the owner's switch; never on the site)."""


@with_config(STRICT)
class ServerReminder(TypedDict):
    """The bot's message that the free try is back."""

    on: bool
    """The player wants it."""
    enabled: bool
    """The owner has it on."""


@with_config(STRICT)
class ServerWallet(TypedDict):
    """The two accounts of the player's stars (owner 2026-12-19). A pack of tries is bought from both
    together, those only to play with first."""

    play: int
    """Topped up and free stars of old: they play, never staked or taken out."""
    out: int
    """Won in the games or given by them: eligible for withdrawal (services/games/withdraw.py)."""


@with_config(STRICT)
class ServerRoomPrize(TypedDict):
    id: int
    stars: int


@with_config(STRICT)
class ServerRoom(TypedDict):
    prizes: list[ServerRoomPrize]
    """The star wheel's sectors in order; the owner edits them (services/games/room.py)."""


@with_config(STRICT)
class ServerTopup(TypedDict):
    """The stars that can be bought (services/games/wallet.py)."""

    packs: list[int]
    min: int
    """The bounds of one's own amount."""
    max: int


@with_config(STRICT)
class ServerWin(TypedDict):
    """One line of the winners feed (services/games/wins_feed.py)."""

    who: str
    """Masked by the server ("А***", or empty)."""
    kind: Literal["videos", "tries", "discount", "stars", "keys"]
    n: int
    """The amount of `kind`."""


@with_config(STRICT)
class TelegramOnly(TypedDict):
    """The game opened on the site only shows itself: it is played in Telegram (webapp/site_gate.py)."""

    url: str
    """The bot's link ("": its name was not known)."""
    support_url: str


@with_config(STRICT)
class ServerState(TypedDict):
    """GET /api/state while the game is open to the player. Once the owner has switched it off, a page still
    open gets an answer without the fields of the new game (view.py `_new_game_json`), the three
    `reels…` and `sectors`: the game keeps its fallbacks for them."""

    games: list[ServerGame]
    free_available: bool
    """The day's free try as in `games`, which is empty when «Барабаны» alone are open."""
    free_resets_in: int
    tries: ServerTries
    reminder: ServerReminder
    keys: int
    stars: int
    """The sum of the two accounts of `wallet`. An answer that tells `stars_balance` alone is split by the
    same rule the server keeps (services/game/wallet.ts `setTotal`)."""
    wallet: ServerWallet
    won_total: int
    """The stars won so far, in the room and in «Барабаны»."""
    room: ServerRoom
    spin_price: int
    """What a play costs in game stars."""
    topup: ServerTopup | None
    """null: the top-up is closed (the bot's setting `game_topup_enabled`), the stars are only won and
    taken out."""
    withdraw: ServerWithdraw
    reels: bool
    """«Барабаны» are open to the player (webapp/api_reels.py)."""
    reels_preview: bool
    """They are closed to the players: this admin alone sees them."""
    reels_waits: bool
    """A prize of theirs waits for the player's answer, closed or not."""
    gifts: ServerGifts
    """The gifts for the stars spent."""
    offer: ServerOffer | None
    """The player's own discount while it lasts."""
    wins_feed: list[ServerWin]
    """The latest wins of other players, newest first (the home's ticker); [] when there are too few."""
    settled: list[int]
    """The player's last invoices that are paid and given, newest first (the page waits for its own)."""
    name: str
    """The player's first name in the bot ("": there is none)."""
    lang: str
    """The player's language in the bot."""
    admin: bool
    """The editor's switch: the player is the owner."""
    reports: bool
    """The server takes the game's error reports (SENTRY_GAME_DSN set; services/errors.ts)."""
    events: bool
    """The server takes the game's analytics events (POSTHOG_KEY set; services/events.ts)."""
    telegram_only: NotRequired[TelegramOnly]
    """Only in a browser on the site."""
