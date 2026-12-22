"""Promo codes: a percent off ONE purchase, taken off both the Stars and the dollar price.

A code works for the kinds of goods in its `scopes`. A scope is a payable's kind key
(services/payables.py `Kind.key`): to let a new kind of goods take promo codes, give it a key
listed in SCOPES (the admin's wizard offers those) and nothing else.

The buyer applies a code on the payment screen: it is remembered in `users.promo_code`, the screen
shows the new prices and every invoice for that item carries the discount. A code only counts as
used when the purchase is paid (`consume`, one conditional UPDATE, so limits hold under parallel
purchases) or, for a 100% code, when the free delivery happens (services/checkout.py)."""

import logging
import math
import re
import secrets
from datetime import UTC, date, datetime, time, timedelta
from zoneinfo import ZoneInfo

from shop_bot.db.models.invoices import Invoice
from shop_bot.db.models.shop import PromoCode
from shop_bot.repos.uow import Uow
from shop_bot.services import throttle
from shop_bot.services.errors import Notice
from shop_bot.services.i18n import mark, t
from shop_bot.services.web_scope import GUEST_NETWORK

logger = logging.getLogger(__name__)
SCOPES: dict[str, str] = {
    "video": "🎬 Купить видео",
    "full_access": "💎 Полный доступ",
    "game_tries": "🍀 Попытки в играх",
}
CODE = re.compile(r"[\w-]{3,32}")
ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"  # no 0/O and 1/I to mix up
GENERATED_LENGTH = 8
MAX_WRONG = 5
MAX_WRONG_NETWORK = 20  # of all the site's guests of one network together
LOCK_SECONDS = 600

NOT_FOUND = mark("Такого промокода нет.")
OFF = mark("Промокод выключен.")
EXPIRED = mark("Срок действия промокода истёк.")
USED_UP = mark("Промокод закончился.")
WRONG_SECTION = mark("Этот промокод не действует для этого раздела.")
ALREADY_USED = mark("Этот промокод у тебя уже использован.")


def normalize(raw: str) -> str:
    """The code as stored: codes do not care about case or spaces around them."""
    return raw.strip().upper()


def valid_code(code: str) -> bool:
    return CODE.fullmatch(code) is not None


async def generate(uow: Uow) -> str:
    while True:
        code = "".join(secrets.choice(ALPHABET) for _ in range(GENERATED_LENGTH))
        if await uow.promos.by_code(code) is None:
            return code


def status(promo: PromoCode, now: datetime) -> str:
    """ "on", or why the code does not work now: "off", "expired", "used_up". `now` is UTC."""
    if not promo.active:
        return "off"
    if promo.expires_at is not None and now >= promo.expires_at:
        return "expired"
    if promo.max_uses is not None and promo.uses >= promo.max_uses:
        return "used_up"
    return "on"


REFUSALS = {"off": OFF, "expired": EXPIRED, "used_up": USED_UP}


async def refusal(
    uow: Uow, promo: PromoCode | None, user_id: int, scope: str | None, now: datetime
) -> str | None:
    """Why `user_id` cannot use the code for goods of kind `scope` (a message to translate with
    t()), None when they can."""
    if promo is None or promo.owner_id not in (None, user_id):
        return NOT_FOUND  # a personal code does not exist for anybody else
    state = status(promo, now)
    if state != "on":
        return REFUSALS[state]
    if scope is not None and scope not in promo.scopes:
        return WRONG_SECTION
    if promo.per_user is not None and await uow.promos.used_by_count(promo.id, user_id) >= (
        promo.per_user
    ):
        return ALREADY_USED
    return None


def _tries(user_id: int) -> list[tuple[str, int, int]]:
    """What counts the wrong codes: (action, whose, limit) for throttle.py."""
    network = GUEST_NETWORK.get()
    shared = [(f"promo {network}", 0, MAX_WRONG_NETWORK)] if network else []
    return [("promo", user_id, MAX_WRONG), *shared]


async def apply(uow: Uow, user_id: int, raw: str, scope: str, now: datetime) -> PromoCode:
    """The buyer typed `raw` on the payment screen of goods of kind `scope`: remembers the code or
    raises a Notice with the reason. Wrong codes lock the input for a while, so codes cannot be
    guessed; a right one between them forgives nothing, or a known code would buy more tries."""
    tries = _tries(user_id)
    left = max(throttle.locked_for(*counted, LOCK_SECONDS) for counted in tries)
    if left:
        raise Notice(
            t(
                "Слишком много неверных попыток. Попробуй через {minutes} мин.",
                minutes=math.ceil(left / 60),
            )
        )
    promo = await uow.promos.by_code(raw)
    why = await refusal(uow, promo, user_id, scope, now)
    if why is not None or promo is None:
        for action, whose, _limit in tries:
            throttle.failed(action, whose)
        raise Notice(t(why or NOT_FOUND))
    user = await uow.users.get(user_id)
    if user is None:
        raise Notice(t("Нажми /start, чтобы начать."))
    user.promo_code = promo.code
    await uow.commit()
    return promo


async def discount_of(uow: Uow, user_id: int, scope: str, now: datetime) -> tuple[int, str | None]:
    """(percent, code) the buyer's remembered code takes off goods of kind `scope`; (0, None)
    when there is none or it does not work any more."""
    user = await uow.users.get(user_id)
    if user is None or not user.promo_code:
        return 0, None
    promo = await uow.promos.by_code(user.promo_code)
    if promo is None or await refusal(uow, promo, user_id, scope, now) is not None:
        return 0, None
    return promo.percent, promo.code


async def consume(uow: Uow, invoice: Invoice, now: datetime) -> bool:
    """Counts the paid `invoice` as a use of its promo code and forgets the code the buyer had
    applied (it was for this one purchase). False when the limits were reached by purchases paid
    meanwhile: the buyer already paid the price they were shown, so the goods are still given and
    the code is not counted over its limit. The caller commits."""
    if not invoice.promo_code:
        return True
    await uow.users.clear_promo(invoice.user_id, invoice.promo_code)
    promo = await uow.promos.by_code(invoice.promo_code)
    if promo is None:  # deleted by an admin meanwhile
        return False
    counted = await uow.promos.consume(promo.id, invoice.user_id, invoice.id, now)
    if not counted:
        logger.warning(
            "Promo code %s is over its limit: invoice %s was paid anyway", promo.code, invoice.id
        )
    return counted


def expires_in(days: int, now: datetime) -> datetime:
    return now + timedelta(days=days)


def end_of_day(day: date, tz: ZoneInfo) -> datetime:
    """The last moment of `day` in the shop's time zone, as UTC."""
    local = datetime.combine(day, time(23, 59, 59), tzinfo=tz)
    return local.astimezone(UTC).replace(tzinfo=None)


def parse_date(raw: str, tz: ZoneInfo, now: datetime) -> datetime:
    """«31.12.2026» -> the end of that day in `tz` (UTC); a date already past is refused."""
    try:
        day = datetime.strptime(raw.strip(), "%d.%m.%Y").date()
    except ValueError as error:
        raise Notice("Напишите дату так: 31.12.2026.") from error
    ends = end_of_day(day, tz)
    if ends <= now:
        raise Notice("Эта дата уже прошла.")
    return ends


def localize(moment: datetime, tz: ZoneInfo) -> datetime:
    return moment.replace(tzinfo=UTC).astimezone(tz)
