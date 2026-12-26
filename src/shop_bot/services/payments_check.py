"""Once a day the shop's payments are compared with Telegram's own list, and the players'
balances (stars, keys, tries) with their ledgers. It tells the admins; nothing is credited, given or
refunded here, but a refund Telegram made that the shop missed is applied as its own update would be
(services/stars_refund.py).

A Stars payment enters the shop through one successful_payment update; if that update is lost,
nothing else in the shop knows of it. getStarTransactions does: the id of a transaction is the
charge id of the payment, and a refund has the id of the payment it returns.

It is a step of the background tick (services/jobs.py), due from HOUR of the shop day until it has
worked once that day. What was done and told is kept in the setting KEY, so a restart neither runs
it again nor repeats an alert. Its session holds no connection while the Stars bots answer."""

import asyncio
import json
import logging
import time
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta

from aiogram import Bot
from aiogram.exceptions import AiogramError, TelegramNotFound, TelegramUnauthorizedError
from aiogram.types import RefundedPayment, StarTransaction, TransactionPartnerUser
from aiogram.utils.token import TokenValidationError

from shop_bot.config import Settings
from shop_bot.db.models.room import BONUS, BOUGHT
from shop_bot.db.models.room import KEY as GAME_KEY
from shop_bot.redact import mask
from shop_bot.repos.uow import Uow
from shop_bot.services.games.daily import day_of, local_now
from shop_bot.services.lifetime import utc_now
from shop_bot.services.notify import to_admins
from shop_bot.services.promo import localize
from shop_bot.services.stars_bot import POOL, PREVIOUS, SETTING, load_previous, real_bot
from shop_bot.services.stars_pool import HOLD, load
from shop_bot.services.stars_refund import stars_refunded
from shop_bot.services.stars_settle import STARS as XTR

logger = logging.getLogger(__name__)
KEY = "payments_check"  # JSON: the day it last worked, its last try, what the admins were told
HOUR = 10  # shop time: the alert comes with a sound, so not while the owner sleeps
RETRY = timedelta(hours=1)
# How far back it looks: as long as a full bot rests in the pool, so a bot that may take payments
# again has none left to look at, and an outage of days is still covered.
WINDOW = HOLD
# A younger payment may still be on its way through the shop; so may all that waited for the bot
# to start, for as long after the start.
SETTLES = timedelta(minutes=10)
PAGE = 100  # the most Telegram gives at once
ANSWER_SECONDS = 10  # for one page
BOT_SECONDS = 30  # for the whole list of one bot: the other steps of the job wait for it
SHOWN = 10
INVOICE = "invoice_payment"  # the kind of transaction of a paid invoice
STARTED = time.monotonic()
WHAT = {GAME_KEY: "ключи", BOUGHT: "купленные попытки", BONUS: "бонусные попытки"}
_Deal = tuple[StarTransaction, TransactionPartnerUser]


@dataclass
class _State:
    day: str = ""  # the shop day it last worked
    tried: datetime = datetime.min
    told: dict[str, str] = field(default_factory=dict)  # Problem.key -> Problem.mark

    @classmethod
    def load(cls, raw: str) -> "_State":
        try:
            saved = json.loads(raw)
            return cls(saved["day"], datetime.fromisoformat(saved["tried"]), dict(saved["told"]))
        except (ValueError, KeyError, TypeError):
            return cls()  # nothing saved, or damaged

    async def save(self, uow: Uow) -> None:
        saved = {"day": self.day, "tried": self.tried.isoformat(), "told": self.told}
        await uow.settings.set(KEY, json.dumps(saved))
        await uow.commit()


@dataclass(frozen=True)
class Problem:
    key: str
    line: str
    mark: str = ""  # told again when it changes


async def check_payments(uow: Uow, bot: Bot, config: Settings) -> None:
    local = local_now(config)
    if local.hour < HOUR or time.monotonic() - STARTED < SETTLES.total_seconds():
        return
    state, now = _State.load(await uow.settings.get(KEY)), utc_now()
    if state.day == day_of(local) or now - state.tried < RETRY:
        return
    state.tried = now  # saved before Telegram is asked: a restart does not ask again at once
    await state.save(uow)
    tokens = await _tokens(uow, config, now - WINDOW)
    await uow.commit()  # the connection goes back while Telegram answers
    lists = await asyncio.gather(*(_transactions(token, now - WINDOW) for token in tokens))
    seen = [transaction for found in lists for transaction in found or []]
    await _apply_refunds(uow, bot, config, seen, now - SETTLES)
    problems = await _payments(uow, config, seen, now - SETTLES) + await _balances(uow)
    await uow.commit()
    new = [p for p in problems if state.told.get(p.key) != p.mark]
    if new and not await to_admins(uow, bot, config, _text(new)):
        return
    if None not in lists:
        # What is gone may be forgotten, but only when every bot was heard.
        found = {p.key for p in problems}
        state.told = {key: value for key, value in state.told.items() if key in found}
        state.day = day_of(local)
    # What did not fit into the message is told next time.
    state.told |= {p.key: p.mark for p in new[:SHOWN]}
    await state.save(uow)


async def _tokens(uow: Uow, config: Settings, since: datetime) -> list[str]:
    """One token for every Stars bot that may hold payments made after `since`."""
    env = config.stars_bot_token.get_secret_value() if config.stars_bot_token else ""
    current = await uow.settings.get(SETTING) or env
    # `filled_at` is empty for a bot replaced by hand too, so such a bot is asked.
    pool = load(await uow.settings.get(POOL))
    spares = [s.token for s in pool if s.filled_at is None or s.filled_at > since]
    replaced = [token for token, _ in load_previous(await uow.settings.get(PREVIOUS), since)]
    by_bot: dict[str, str] = {}
    for token in filter(None, [current, *spares, *replaced]):
        by_bot.setdefault(token.partition(":")[0], token)  # the newest token of a bot goes first
    return list(by_bot.values())


async def _transactions(token: str, since: datetime) -> list[StarTransaction] | None:
    """The bot's transactions made after `since`; None when Telegram has to be asked again.
    A revoked token will never answer: its bot is left out."""
    name = token.partition(":")[0]
    try:
        bot = real_bot(token)
        try:
            async with asyncio.timeout(BOT_SECONDS):
                return await _walk(bot, since)
        finally:
            await bot.session.close()
    except (TelegramUnauthorizedError, TelegramNotFound, TokenValidationError) as error:
        logger.warning("Payments check: the Stars bot %s is left out: %s", name, mask(str(error)))
        return []
    except (AiogramError, TimeoutError) as error:
        why = mask(f"{type(error).__name__}: {error}")
        logger.error("Payments check: the Stars bot %s did not give its list: %s", name, why)
        return None


async def _walk(bot: Bot, since: datetime) -> list[StarTransaction]:
    """Telegram lists the oldest first and only skips a number of them, so the whole list is
    read to its empty end."""
    found: list[StarTransaction] = []
    offset = 0
    while page := (
        await bot.get_star_transactions(offset, PAGE, request_timeout=ANSWER_SECONDS)
    ).transactions:
        offset += len(page)
        found += [t for t in page if _at(t) > since]
    return found


def _at(transaction: StarTransaction) -> datetime:
    return transaction.date.astimezone(UTC).replace(tzinfo=None)


async def _apply_refunds(
    uow: Uow, bot: Bot, config: Settings, seen: list[StarTransaction], until: datetime
) -> None:
    """The refunds of credited payments no update brought (the bot was replaced, or the database did not take
    it). One that still fails stays credited, and `_payments` tells of it."""
    returned = {
        deal.id: (deal, deal.receiver)
        for deal in seen
        if isinstance(deal.receiver, TransactionPartnerUser) and _at(deal) < until
    }
    status = await uow.stars_payments.statuses(set(returned))
    for charge_id, (deal, buyer) in returned.items():
        if status.get(charge_id) == "credited":
            refund = RefundedPayment(
                currency=XTR,
                total_amount=deal.amount,
                invoice_payload=buyer.invoice_payload or "",
                telegram_payment_charge_id=charge_id,
            )
            await stars_refunded(uow, bot, config, refund)


async def _payments(
    uow: Uow, config: Settings, seen: list[StarTransaction], until: datetime
) -> list[Problem]:
    paid: dict[str, _Deal] = {}
    returned: dict[str, _Deal] = {}
    for deal in seen:
        payer, receiver = deal.source, deal.receiver
        if isinstance(payer, TransactionPartnerUser) and payer.transaction_type == INVOICE:
            paid[deal.id] = (deal, payer)
        elif isinstance(receiver, TransactionPartnerUser):
            returned[deal.id] = (deal, receiver)
    status = await uow.stars_payments.statuses({*paid, *returned})

    def line(deal: StarTransaction, user: TransactionPartnerUser) -> str:
        return (
            f"{deal.amount} ⭐ {localize(_at(deal), config.tz):%d.%m.%Y %H:%M}, "
            f"счёт {user.invoice_payload or 'не указан'}, покупатель id {user.user.id}, "
            f"платёж {deal.id}"
        )

    lost = [
        Problem(f"lost:{key}", f"Платежа нет в базе: {line(*found)}")
        for key, found in paid.items()
        # one that was returned already owes nobody anything
        if key not in status and key not in returned and _at(found[0]) < until
    ]
    refunds = [
        Problem(f"refund:{key}", f"Возврат не отмечен в базе: {line(*found)}")
        for key, found in returned.items()
        if status.get(key) == "credited" and _at(found[0]) < until
    ]
    return lost + refunds


async def _balances(uow: Uow) -> list[Problem]:
    off_ledger = await uow.wallet.off_ledger()
    stars_off = [
        Problem(
            f"balance:{user_id}",
            f"Баланс игрока id {user_id}: на счёте {stars} ⭐, по истории {ledger} ⭐",
            mark=str(stars - ledger),
        )
        for user_id, stars, ledger in off_ledger
    ]
    told = {user_id for user_id, *_ in off_ledger}  # one line about a player's stars is enough
    accounts_off = [
        Problem(
            f"balance:out:{user_id}",
            f"Баланс игрока id {user_id}: на счёте {stars} ⭐, а вывести можно {out} ⭐, хотя звёзд "
            "он не покупал",
            mark=str(stars - out),
        )
        for user_id, stars, out in await uow.wallet.off_accounts()
        if user_id not in told
    ]
    others_off = [
        Problem(
            f"balance:{what}:{user_id}",
            f"Баланс игрока id {user_id}, {WHAT[what]}: на счёте {count}, по истории {ledger}",
            mark=str(count - ledger),
        )
        for user_id, what, count, ledger in await uow.wallet.try_key_moves.off_ledger()
    ]
    return stars_off + accounts_off + others_off


def _text(problems: list[Problem]) -> str:
    lines = [f"• {p.line}" for p in problems[:SHOWN]]
    if len(problems) > SHOWN:
        lines.append(f"…и ещё {len(problems) - SHOWN}")
    return "\n".join(
        [
            f"⚠️ Сверка платежей и балансов: расхождений — {len(problems)}.",
            *lines,
            "Бот ничего не зачислил и не вернул: проверьте вручную.",
        ]
    )
