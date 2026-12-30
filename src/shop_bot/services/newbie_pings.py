"""The newbie's timed messages, each once per person, each its own DB screen with the name above
the owner's text (repos/newbie_pings.py says who is due which):

- «no_luck»: 5 min after the first /start, never opened «Зона удачи» — the personal discount;
- «free_try»: 5 min after first opening it, has not played — «a free try is waiting», Mini App;
- «luck_discount»: still has not played 5 min after that — the personal discount;
- «left_try»: a scenario left halfway 5 min ago, tries left — «a try is left», Mini App;
- «burns»: the personal discount ends in 3 hours, unused — a reminder with the buy button.

Nothing more for who has bought anything. Only for accounts made after the feature first started
(`SINCE`, set on the first start by services/seed.py): the base from before gets none. The owner
switches each message in «🔔 Уведомления».

The row is written before the message goes out (db/models/newbie_pings.py), the check is made
again right before, and a message with the discount goes only if `grant` gives one: the discount
is one per person (services/personal_discount.py). A message goes once it has done its job
(services/ping_cleanup.py)."""

import logging
from dataclasses import dataclass
from datetime import datetime

from aiogram import Bot

from shop_bot import analytics
from shop_bot.config import Settings
from shop_bot.db.models.newbie_pings import NewbiePing
from shop_bot.repos.newbie_pings import BURNS, FREE_TRY, LEFT_TRY, LUCK_DISCOUNT, NO_LUCK
from shop_bot.repos.uow import Uow
from shop_bot.services import admins
from shop_bot.services.entities import name_marks
from shop_bot.services.games import new_game
from shop_bot.services.games.buttons import play_slot
from shop_bot.services.i18n import BASE, mark, t, using
from shop_bot.services.identity import shown_name
from shop_bot.services.lifetime import utc_now
from shop_bot.services.messenger import MessengerError, RetryLater, Unreachable, send_screen
from shop_bot.services.personal_discount import active, grant
from shop_bot.services.ping_cleanup import clear, on_site
from shop_bot.services.render import Rendered
from shop_bot.services.screens import compose
from shop_bot.services.seed_data import NEWBIE_PINGS_SINCE

logger = logging.getLogger(__name__)
REASON = "timer"  # personal_discounts.reason of a discount these messages gave
PER_TICK = 20  # messages per background tick, all kinds together
SENT, NOT, SLOW = "sent", "not", "slow"
HELLO = mark("{name},")


@dataclass(frozen=True)
class Kind:
    key: str
    title: str  # in the admin
    discount: bool = False  # gives the personal discount
    mini_app: bool = False  # its button opens the Mini App

    @property
    def has_discount(self) -> bool:
        """Offers a new discount or reminds the player of an active one."""
        return self.discount or self.key == BURNS


KINDS = (
    Kind(NO_LUCK, "Скидка: не открыл Зону удачи", discount=True),
    Kind(FREE_TRY, "Бесплатная попытка ждёт", mini_app=True),
    Kind(LUCK_DISCOUNT, "Скидка: открыл, но не крутил", discount=True),
    Kind(LEFT_TRY, "Осталась попытка", mini_app=True),
    Kind(BURNS, "Скидка сгорит через 3 часа"),
)

KIND = {kind.key: kind for kind in KINDS}


def screen_key(kind: str) -> str:
    return f"ping_{kind}"


def switch_key(kind: str) -> str:
    return f"newbie_ping_{kind}"


async def since(uow: Uow) -> datetime | None:
    raw = await uow.settings.get(NEWBIE_PINGS_SINCE)
    try:
        return datetime.fromisoformat(raw) if raw else None
    except ValueError:
        return None


async def ping_screen(uow: Uow, kind: Kind, user_id: int, url: str, named: bool = True) -> Rendered:
    """`url`: the address «Играть» opens (none: no such button). `named`: with the person's name
    above the owner's text, as it is sent."""
    user = await uow.users.get(user_id) if named else None
    name = shown_name(user.first_name) if user is not None else ""
    head = f"{t(HELLO, name=name)} " if name else ""
    slots = {"play": play_slot(url)} if url else {}
    return await compose(
        uow,
        screen_key(kind.key),
        head=head,
        head_entities=name_marks(head, name),
        slots=slots,
        as_rich=True,
    )


@dataclass(frozen=True)
class Tick:
    """What every message of one background tick shares."""

    uow: Uow
    bot: Bot
    config: Settings
    now: datetime  # naive UTC
    start: datetime  # NEWBIE_PINGS_SINCE
    # what «Играть» opens (new_game.games_url, read once a tick); "": the game is closed and the
    # messages about a try waiting in it are not sent
    url: str


async def run_pings(uow: Uow, bot: Bot, config: Settings) -> None:
    start = await since(uow)
    if start is None:
        return  # not started yet: nobody is new
    url = await new_game.games_url(uow, config.webapp_url)
    tick = Tick(uow, bot, config, utc_now(), start, url)
    budget = PER_TICK
    waiting = await uow.newbie_pings.retries(budget)  # Telegram asked to wait: theirs first
    # Plain values, not rows: a rollback expires every loaded row.
    for ping_id, key, user_id in [(row.id, row.kind, row.user_id) for row in waiting]:
        budget -= 1
        if await _guarded(tick, key, user_id, ping_id) == SLOW:
            return
    skip = await admins.all_ids(uow, config)  # admins are not the audience
    for kind in await _switched_on(tick):
        if budget <= 0:
            return
        for user_id in await uow.newbie_pings.due(kind.key, tick.now, start, skip, budget):
            budget -= 1
            if await _guarded(tick, kind.key, user_id) == SLOW:
                return


async def _guarded(tick: Tick, key: str, user_id: int, ping_id: int | None = None) -> str:
    """`deliver`, where a crash is logged and gives this message up: the others go on, and it does
    not come back first on every tick. `ping_id`: the row of a message tried again."""
    uow = tick.uow
    try:
        row = None if ping_id is None else await uow.newbie_pings.get(ping_id)
        return await deliver(tick, KIND[key], user_id, row)
    except Exception:
        logger.exception("Newbie message %s to %s failed", key, user_id)
        await uow.rollback()
        await uow.newbie_pings.give_up(user_id, key, tick.now)
        await uow.commit()
        return NOT


async def _switched_on(tick: Tick) -> list[Kind]:
    return [
        kind
        for kind in KINDS
        if await tick.uow.settings.get_bool(switch_key(kind.key))
        and (tick.url or not kind.mini_app)
    ]


async def deliver(tick: Tick, kind: Kind, user_id: int, row: NewbiePing | None = None) -> str:
    """Sends `kind` to `user_id` if they are still due: SENT, NOT (not due, or failed) or SLOW
    (Telegram asked to wait: the row waits as "retry"). `row`: a message tried again."""
    uow = tick.uow
    row = await _claim(tick, kind, user_id) if row is None else await _again(tick, kind, row)
    await uow.commit()
    if row is None or row.status == "skipped":
        return NOT
    try:
        user = await uow.users.get(user_id)
        await clear(uow, tick.bot, user_id)  # the one before goes: at most one is seen
        await uow.commit()  # no SQLite lock is held while Telegram answers
        with using(user.lang if user is not None and user.lang else BASE):
            screen = await ping_screen(uow, kind, user_id, tick.url)
            row.message_id = await send_screen(tick.bot, user_id, screen)
        row.on_site = on_site(user_id)
    except RetryLater:
        row.status = "retry"
        await uow.commit()
        return SLOW
    except Exception as error:  # one message not sent never stops the others or the tick
        level = logging.INFO if isinstance(error, MessengerError) else logging.ERROR
        logger.log(level, "Newbie message %s not sent to %s: %s", kind.key, user_id, error)
        row.status = "failed"
        if isinstance(error, Unreachable):
            await uow.users.mark_blocked([user_id])
        await uow.commit()
        return NOT
    row.status = "done"
    await uow.commit()
    if kind.key in KIND:
        analytics.capture(
            user_id,
            "ping_sent",
            {"kind": kind.key, "has_discount": kind.has_discount, "source": "server"},
        )
    return SENT


async def _claim(tick: Tick, kind: Kind, user_id: int) -> NewbiePing | None:
    """The row of a first try, with the discount given if the message gives one."""
    uow, now = tick.uow, tick.now
    if not await uow.newbie_pings.due(kind.key, now, tick.start, user_id=user_id):
        return None  # played, paid or got it meanwhile
    row = await uow.newbie_pings.claim(user_id, kind.key, now)
    if row is None:
        return None
    if kind.discount and await grant(uow, user_id, now, REASON) is None:
        row.status = "skipped"  # had their discount already: the message would promise nothing
    if kind.key == BURNS and await active(uow, user_id, now) is None:
        row.status = "skipped"
    return row


async def _again(tick: Tick, kind: Kind, row: NewbiePing) -> NewbiePing:
    """A message Telegram made wait: still sent if its condition holds and the discount it is
    about (given on the first try) can still be used."""
    uow, now = tick.uow, tick.now
    due = await uow.newbie_pings.due(kind.key, now, tick.start, user_id=row.user_id, again=True)
    closed = kind.mini_app and not tick.url
    if not due or closed or (kind.has_discount and await active(uow, row.user_id, now) is None):
        row.status = "skipped"
    return row
