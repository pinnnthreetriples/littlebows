"""Plain rows of the admin drill-down lists: no ORM objects leave the repos."""

from dataclasses import dataclass
from datetime import datetime


@dataclass(frozen=True)
class Who:
    """A person as the lists name them. The user's row may be gone: only the id is certain."""

    user_id: int
    username: str | None = None
    first_name: str | None = None

    @property
    def label(self) -> str:
        """«@ник», else the profile name with its spaces and line breaks folded into one line, else
        «—»; never the id."""
        named = f"@{self.username}" if self.username else " ".join((self.first_name or "").split())
        return named or "—"


@dataclass(frozen=True)
class Totals:
    """What a list adds up to: `rows` lines (the pages), `items` things in them (videos),
    `people` distinct users."""

    rows: int = 0
    items: int = 0
    people: int = 0


@dataclass(frozen=True)
class OrderRow:
    """One recipient of videos: an order, or a lone video issue that has no order any more.
    `link_ids` hold 0 for a video that left the archive."""

    who: Who
    at: datetime
    link_ids: tuple[int, ...]
    order_id: int | None
    source: str | None
    game: str | None = None


@dataclass(frozen=True)
class PlayRow:
    """One play of a game. `prize` is the prize's own title as it was won, None when unnamed;
    `discount` is the percent off the play won, 0 when none."""

    who: Who
    at: datetime
    game: str | None
    free: bool
    videos: int
    tries: int
    prize: str | None
    discount: int = 0
    stars: int = 0  # game stars won: only «Барабаны» give them


@dataclass(frozen=True)
class SpinRow:
    """One spin of «Барабаны»."""

    play_id: int
    at: datetime
    who: Who
    source: str
    kind: str
    amount: int
    cost: int  # the stars really paid for it
    gears: int | None  # caught in the round it used; None: it used none
    added: bool  # they brought the prize


@dataclass(frozen=True)
class PayInfo:
    """How an invoice was paid. `refunded`: Telegram took the Stars back."""

    kind: str
    item: int
    method: str
    stars: int
    cents: int
    promo_code: str | None
    refunded: bool


@dataclass(frozen=True)
class PayRow:
    who: Who
    at: datetime
    pay: PayInfo


@dataclass(frozen=True)
class NewUserRow:
    who: Who
    at: datetime
    source: str | None


@dataclass(frozen=True)
class PromoUseRow:
    who: Who
    at: datetime
    code: str | None


@dataclass(frozen=True)
class ActiveRow:
    who: Who
    at: datetime
    played: bool
    paid: bool


@dataclass(frozen=True)
class CameRow:
    """A person who came: `at` is when they came on their last day of the period, `places` where
    they were in it (repos/day_visits.py PLACES)."""

    who: Who
    at: datetime
    joined: datetime | None
    places: tuple[str, ...]


@dataclass(frozen=True)
class VideoItem:
    """A video of an order. `link_id` is None when the archive no longer has it; `status` is the
    delivery's status, None when the order has no delivery rows (a gift, an old order)."""

    link_id: int | None
    url: str
    status: str | None = None
    attempts: int = 0
    error: str = ""
    at: datetime | None = None


@dataclass(frozen=True)
class PlayInfo:
    game: str | None
    free: bool
    videos: int
    tries: int
    prize: str | None


@dataclass(frozen=True)
class OrderCard:
    order_id: int
    who: Who
    source: str | None
    title: str
    at: datetime
    pay: PayInfo | None
    play: PlayInfo | None
    items: tuple[VideoItem, ...]


@dataclass(frozen=True)
class GameStats:
    """Plays of a game and the videos they gave, by the try spent (GamePlay.source)."""

    free_plays: int = 0
    bonus_plays: int = 0  # with a won or gifted try
    bought_plays: int = 0
    free_videos: int = 0
    bonus_videos: int = 0
    bought_videos: int = 0

    @property
    def plays(self) -> int:
        return self.free_plays + self.bonus_plays + self.bought_plays

    @property
    def videos(self) -> int:
        return self.free_videos + self.bonus_videos + self.bought_videos
