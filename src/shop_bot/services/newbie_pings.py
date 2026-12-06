"""The newbie's timed messages, each once per person, each its own DB screen with the name above
the owner's text (repos/newbie_pings.py says who is due which):

- «no_luck»: 10 min after the first /start, never opened «Зона удачи» — the personal discount;
- «free_try»: 10 min after first opening it, has not played — «a free try is waiting», Mini App;
- «luck_discount»: still has not played 10 min after that — the personal discount;
- «left_try»: a scenario left halfway 10 min ago, tries left — «a try is left», Mini App;
- «burns»: the personal discount ends in 3 hours, unused — a reminder with the buy button.

Nothing more for who has bought anything. Only for accounts made after the feature first started
(`SINCE`, set on the first start by services/seed.py): the base from before gets none. The owner
switches each message in «🔔 Уведомления».

The row is written before the message goes out (db/models/newbie_pings.py), the check is made
again right before, and a message with the discount goes only if `grant` gives one: the discount
is one per person (services/personal_discount.py)."""

import logging
from dataclasses import dataclass
from datetime import datetime

from aiogram import Bot

from shop_bot.config import Settings
from shop_bot.repos.newbie_pings import BURNS, FREE_TRY, LEFT_TRY, LUCK_DISCOUNT, NO_LUCK
from shop_bot.repos.uow import Uow
from shop_bot.services import admins
from shop_bot.services.games.buttons import play_slot
from shop_bot.services.i18n import BASE, mark, t, using
from shop_bot.services.lifetime import utc_now
from shop_bot.services.messenger import MessengerError, Unreachable, send_screen
from shop_bot.services.personal_discount import active, grant
from shop_bot.services.render import Rendered
from shop_bot.services.screens import compose
from shop_bot.services.seed_data import NEWBIE_PINGS_SINCE

logger = logging.getLogger(__name__)
REASON = "timer"  # personal_discounts.reason of a discount these messages gave
PER_TICK = 20  # messages per background tick, all kinds together
HELLO = mark("{name},")


@dataclass(frozen=True)
class Kind:
    key: str
    title: str  # in the admin
    discount: bool = False  # gives the personal discount
    mini_app: bool = False  # its button opens the Mini App


KINDS = (
    Kind(NO_LUCK, "Скидка: не открыл Зону удачи", discount=True),
    Kind(FREE_TRY, "Бесплатная попытка ждёт", mini_app=True),
    Kind(LUCK_DISCOUNT, "Скидка: открыл, но не крутил", discount=True),
    Kind(LEFT_TRY, "Осталась попытка", mini_app=True),
    Kind(BURNS, "Скидка сгорит через 3 часа"),
)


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


async def ping_screen(uow: Uow, kind: Kind, user_id: int, config: Settings) -> Rendered:
    user = await uow.users.get(user_id)
    name = user.first_name if user is not None else ""
    head = f"{t(HELLO, name=name)} " if name else ""
    slots = {"play": play_slot(config.webapp_url)} if config.webapp_url else {}
    return await compose(uow, screen_key(kind.key), head=head, slots=slots)


async def run_pings(uow: Uow, bot: Bot, config: Settings) -> None:
    start = await since(uow)
    if start is None:
        return  # not started yet: nobody is new
    now = utc_now()
    skip = await admins.all_ids(uow, config)  # admins are not the audience
    budget = PER_TICK
    for kind in KINDS:
        if budget <= 0:
            break
        if not await uow.settings.get_bool(switch_key(kind.key)):
            continue
        if kind.mini_app and not config.webapp_url:
            continue
        for user_id in await uow.newbie_pings.due(kind.key, now, start, skip, budget):
            budget -= 1
            await deliver(uow, bot, config, kind, user_id, now, start)


async def deliver(
    uow: Uow, bot: Bot, config: Settings, kind: Kind, user_id: int, now: datetime, start: datetime
) -> bool:
    """Sends `kind` to `user_id` if they are still due; True when it went out."""
    if not await uow.newbie_pings.due(kind.key, now, start, user_id=user_id):
        return False  # played, paid or got it meanwhile
    row = await uow.newbie_pings.claim(user_id, kind.key, now)
    if row is None:
        return False
    if kind.discount and await grant(uow, user_id, now, REASON) is None:
        row.status = "skipped"  # had their discount already: the message would promise nothing
    if kind.key == BURNS and await active(uow, user_id, now) is None:
        row.status = "skipped"
    await uow.commit()
    if row.status == "skipped":
        return False
    user = await uow.users.get(user_id)
    try:
        with using(user.lang if user is not None and user.lang else BASE):
            await send_screen(bot, user_id, await ping_screen(uow, kind, user_id, config))
    except MessengerError as error:
        logger.info("Newbie message %s not sent to %s: %s", kind.key, user_id, error)
        row.status = "failed"
        if isinstance(error, Unreachable):
            await uow.users.mark_blocked([user_id])
        await uow.commit()
        return False
    row.status = "done"
    await uow.commit()
    return True
