"""A play, and the player's choices for what it won."""

from typing import Literal, NotRequired, TypedDict

from pydantic import with_config

from shop_bot.services.games.shapes import STRICT
from shop_bot.services.games.shapes.offer import ServerOffer
from shop_bot.services.games.shapes.room import ServerWithdraw

type ReelsKind = Literal["empty", "stars", "videos", "tries", "discount", "coupon"]


@with_config(STRICT)
class ServerStreakGift(TypedDict):
    """A gift of the days in a row (services/games/streak.py)."""

    kind: Literal["try", "key", "coupon", "stars"]
    amount: int
    """Tries, keys, percent or stars."""
    left: NotRequired[int]
    """Only a coupon burns: the seconds it has."""


@with_config(STRICT)
class PlayParams(TypedDict):
    """How the game shows the prize drawn: each kind of game has its own."""

    segment: NotRequired[int]
    """Only the wheel (services/games/play.py): the prize's place in the tier's `prizes`."""
    reveal: NotRequired[list[int]]
    """Only «Сапёр» (services/games/sapper.py): the sectors the hats show, in order (the last of a bomb
    is its «Пусто»)."""
    bomb: NotRequired[bool]
    """Only «Сапёр»: nothing is won."""


@with_config(STRICT)
class PlayCard(TypedDict):
    """A card of a held deck: one video."""

    id: int
    name: str
    peek: str | None
    """The address of the video's blurred piece (a frame sheet the bot cut from it; games/chest/peek.ts);
    null: none."""


@with_config(STRICT)
class Chests(TypedDict):
    """The three closed chests of one won video (services/games/chests.py): the server says nothing of
    what they hold."""

    count: int
    price: int
    """Of the two others, in tries: the first one is free (services/games/video_price.py)."""
    left: int
    """The seconds to choose."""
    peeks: NotRequired[list[str]]
    """Only while the owner's switch «Предпоказ видео» is on (services/games/peek.py): the addresses of the
    blurred pieces of the videos the chests hold, in order, "" for a video without one."""


@with_config(STRICT)
class Sale(TypedDict):
    """The three chests of a «Скидка» sector (services/games/sale.py): with the play, and as the answer
    of POST /api/play/sale."""

    percent: int
    """Off the price of a video."""
    price: int
    """The price of a video in tries (services/games/video_price.py)."""
    unit: int
    """What a video costs here: `price` with `percent` off."""
    state: Literal["held", "rest", "done"]
    """"held" while all three are offered, "rest" after one was bought (the others are), "done" once over."""
    chest: int | None
    """The one bought last."""
    bought: int
    """How many are bought."""
    taken: list[int]
    """The chests bought so far (any one, in any order)."""
    count: NotRequired[int]
    """Only with the play."""
    peeks: NotRequired[list[str]]
    """Only with the play: the blurred pieces in the chests' order ("" once bought, or without one)."""
    tries: NotRequired[int]
    """Only in the answer to the player's choice: the balance now."""


@with_config(STRICT)
class ReelLine(TypedDict):
    """A line that won."""

    path: list[int]
    """The row on each reel."""
    n: int
    """3 or 4 reels from the first."""


@with_config(STRICT)
class ReelGears(TypedDict):
    """The gears of a spin (services/games/reels/gears.py)."""

    offered: bool
    """A round of them comes after this spin."""
    used: int | None
    """Caught in the round this spin used; null: it used none."""
    added: bool
    """They brought the prize."""
    next: int | None
    """How many spins at least until a round may be offered; null but in the answers of «Барабаны»
    themselves (webapp/api_reels.py)."""


@with_config(STRICT)
class PlayReels(TypedDict):
    """What a spin of «Барабаны» showed (services/games/reels/view.py)."""

    grid: list[list[str]]
    """4 rows of 4 symbols, top to bottom."""
    lines: list[ReelLine]
    kind: ReelsKind
    amount: int
    paid: bool
    """By a bought try."""
    ticket: Literal["free", "bonus", "bought"]
    cost: int
    """Its share of the stars paid for the pack; 0: a try nobody paid for with money."""
    gears: ReelGears
    tease_peeks: NotRequired[list[str]]
    """POST /api/reels/spin only. Independent previews for the reels, empty to clear them."""


@with_config(STRICT)
class Play(TypedDict):
    """POST /api/play, POST /api/reels/spin, the `waits` of GET /api/reels, and GET /api/plays/last
    (null: there is none to show again, or the play asked for by `?play=<id>` is over,
    services/games/unseen.py; without the new game's fields once the owner has switched the game off:
    view.py `play_json`)."""

    play_id: int
    prize_id: int | None
    """null: a spin of «Барабаны», whose prizes are its own."""
    game_id: int
    tier_id: int | None
    order_id: int | None
    videos: int
    won_tries: int
    """The tries the prize added; `tries` is the balance now."""
    discount: int
    """The percent off regular videos the prize gave; 0: none."""
    coupon: bool
    """The discount came as the 24-hour coupon (the sector's own kind, or the chests could not be offered)."""
    sale: NotRequired[Sale]
    """Only a «Скидка» sector's chests while they are offered (services/games/sale.py)."""
    product_name: str
    price_cents: int
    price_stars: int
    """The videos' shop price in stars (0: none, the dollars are shown)."""
    free: bool
    tries: int
    rarity: int
    params: PlayParams
    sector: int | None
    """The place in the tier's `sectors` of what was won; null: «Барабаны», or a prize edited away since."""
    stars_balance: int
    keys: int
    """The keys the player has now, a gift's key too."""
    gifts_spent: int
    """The stars spent on plays in all, this one too (services/games/gifts.py)."""
    held: NotRequired[bool]
    """Only while the videos wait for the player's choice (services/games/hold.py)."""
    cards: NotRequired[list[PlayCard]]
    """Only a held deck."""
    reels: NotRequired[PlayReels]
    """Only a spin of «Барабаны» (GET /api/plays/last may return one)."""
    withdraw: NotRequired[ServerWithdraw]
    """Only the answer to a spin of «Барабаны» that won stars (webapp/api_reels.py)."""
    chests: NotRequired[Chests]
    """Only one held video, given as three closed chests instead of the cards."""
    streak_bonus: int
    """The bonus tries the days in a row gave with the play; 0: none."""
    streak_gift: ServerStreakGift | None
    """The gift of the daily streak that came with the play."""
    streak_days: int
    """The days in a row the gift is for; 0: no gift."""
    offer: ServerOffer | None
    """The player's discount after a play that won one (or ended the newbie's scenario); null after any
    other play."""


@with_config(STRICT)
class ChestAnswer(TypedDict):
    """POST /api/play/chest: the player's choice of the three chests."""

    outcome: Literal["one", "all", "sell", "late"]
    """"one" (a chest for free, another one for tries or none), "all" (the three: one free, two for
    tries), "sell" (a key), "late" (time ran out)."""
    chest: int | None
    """The free one."""
    taken: list[int]
    """The chests that are his so far."""
    keys: int
    tries: int
    """The balance now."""
    stars_balance: int
    """Read by a page opened before the prices were in tries."""
    rest: Literal["held", "taken", "gone"] | None
    """The chests left after the first choice (services/games/chest_rest.py): "held" while they are offered,
    "taken" once all are bought, "gone" once declined or over; null: none left."""
    offer: NotRequired[ServerOffer | None]
    """Not after «rest» and «skip»."""


@with_config(STRICT)
class DeckAnswer(TypedDict):
    """POST /api/play/choose: the player's choice for a deck (services/games/deck.py)."""

    keys: int
    """The balance now."""
    sold: int
    kept: int
