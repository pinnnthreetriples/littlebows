"""What the buttons of the card do (spec, sections 10 and 11).

Every function answers with the text of an answer (protocol.answer / refuse): the widget only
shows what comes back. The bot decides everything: the count must be one the shop sells, the sum
the widget shows must be the sum the bot computes (else nothing is bought: `quote_changed`), and
one purchase operation per card is accepted at a time, remembered by its nonce, so a repeated tap
or a restart never opens a second invoice.

An invoice is made by a task of its own, after the operation is committed: SQLite is not held
while Telegram is asked, and a slow Telegram only delays the answer (`prep`), not the purchase."""

import asyncio
import logging
from dataclasses import dataclass, replace

from aiogram import Bot
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.video_widget import VideoWidgetCard
from shop_bot.repos.uow import Uow
from shop_bot.services.checkout import open_free, open_invoice
from shop_bot.services.errors import Notice
from shop_bot.services.fulfil import deliver
from shop_bot.services.i18n import current, using
from shop_bot.services.lifetime import utc_now
from shop_bot.services.locks import user_lock
from shop_bot.services.payables import price_of
from shop_bot.services.videos import SOURCE, quote
from shop_bot.services.widgets.protocol import Command, answer, refuse
from shop_bot.services.widgets.state import build, frame, live_invoice, selection

logger = logging.getLogger(__name__)
WAIT_SECONDS = 3.0  # how long a purchase waits for its invoice before it answers «prep»
RESUME_AFTER = 20.0  # an accepted operation older than this with no task here is picked up again
_tasks: dict[int, asyncio.Task[None]] = {}
Maker = async_sessionmaker[AsyncSession]


@dataclass
class Env:
    uow: Uow
    config: Settings
    stars_bot: Bot | None
    maker: Maker
    user_id: int
    enabled: bool


async def locate(
    uow: Uow, user_id: int, chat_id: int, message_id: int
) -> tuple[VideoWidgetCard | None, str]:
    """The card of this message, or the refusal to give: nobody learns whose a card is."""
    card = await uow.widgets.by_message(chat_id, message_id)
    if card is None:
        return None, "closed"
    return (card, "") if card.user_id == user_id else (None, "forbidden")


async def _say(env: Env, card: VideoWidgetCard | int, code: str = "ok") -> str:
    """The answer with the card as it is now. After a rollback the loaded card is expired and
    cannot be read: pass its id (read before) and it is loaded again."""
    fresh = await env.uow.widgets.get(card if isinstance(card, int) else card.id)
    if fresh is None:
        return refuse("closed")
    state = await build(env.uow, env.config, env.stars_bot, fresh, enabled=env.enabled)
    return answer(state, code)


async def handle(env: Env, command: Command, card: VideoWidgetCard) -> str:
    """The answer to a request of the card's own widget (g refresh, s count, c buy, f free)."""
    if card.status == "active" and card.lang != current():  # the language changed: a new card
        await env.uow.widgets.settle(card.id, "closed")
        await env.uow.commit()
        card = await env.uow.widgets.get(card.id) or card
    if command.action == "g":
        await _resume(env, card)
        return await _say(env, card)
    if card.status != "active" or not env.enabled:
        return await _say(env, card, "closed")
    if command.action == "s":
        return await choose(env, card, command)
    return await purchase(env, card, command)


async def choose(env: Env, card: VideoWidgetCard, command: Command) -> str:
    """`v1:s`: sets the count (an absolute number, never «one more»)."""
    if card.op_status == "accepted":
        return await _say(env, card, "busy")
    if command.rev != card.rev:
        return await _say(env, card, "stale")
    if not (await frame(env.uow, env.user_id)).allows(command.count):
        return await _say(env, card, "invalid")
    open_invoice_ = await live_invoice(env.uow, card)
    if command.count != card.count or open_invoice_ is not None:
        detach = open_invoice_ is not None  # «Изменить количество» on the invoice
        if not await env.uow.widgets.choose(card.id, command.rev, command.count, detach=detach):
            return await _say(env, card, "stale")
    elif card.op_status == "failed":
        await env.uow.widgets.clear_failure(card.id)
    await env.uow.commit()
    return await _say(env, card)


async def purchase(env: Env, card: VideoWidgetCard, command: Command) -> str:
    """`v1:c` and `v1:f`: the one place a purchase starts."""
    kind = "buy" if command.action == "c" else "free"
    card_id = card.id
    if command.nonce == card.op_nonce:
        return await _replay(env, card, command, kind)
    if command.rev != card.rev:
        return await _say(env, card, "stale")
    if card.op_status == "accepted":
        return await _say(env, card, "busy")
    if command.count != card.count:
        return await _say(env, card, "invalid")
    changed = await _changed(env, card, command, kind)
    if changed is not None:
        return changed
    now = utc_now()
    if not await env.uow.widgets.accept(
        card.id, command.nonce, kind, command.count, command.total, now
    ):
        return await _say(env, card, "busy")
    await env.uow.commit()  # the operation is kept before Telegram is asked for anything
    if kind == "free":
        await _make_free(env, card_id, command)
    else:
        _launch(env, card_id, command)
        await _wait(card_id)
    return await _say(env, card_id)


async def _changed(env: Env, card: VideoWidgetCard, command: Command, kind: str) -> str | None:
    """Refuses, with the state as it is now, when the card is not what the buyer was shown."""
    now = await selection(env.uow, env.config, env.stars_bot, card)
    free = bool(now.get("fr"))
    if now["s"] in ("none", "lim"):
        return answer(now, "quote_changed")
    if kind == "free" and not free:
        return answer({**now, "s": "chg", "ot": 0}, "quote_changed")
    if kind == "buy" and free:
        return answer({**now, "s": "chg", "ot": command.total}, "quote_changed")
    if kind == "buy" and now["s"] == "nopay":
        return answer(now, "payment_unavailable")
    if kind == "buy" and now["t"] != command.total:
        return answer({**now, "s": "chg", "ot": command.total}, "quote_changed")
    return None


async def _replay(env: Env, card: VideoWidgetCard, command: Command, kind: str) -> str:
    """The same nonce again: the result of the first time, never a second purchase."""
    if (card.op_kind, card.op_count, card.op_total) != (kind, command.count, command.total):
        return await _say(env, card, "invalid")
    if card.op_status == "accepted":
        await _resume(env, card)
        await _wait(card.id)
    return await _say(env, card)


def _launch(env: Env, card_id: int, command: Command) -> None:
    """Makes the invoice in a task of its own; one per card."""
    if card_id in _tasks:
        return
    job = Job(env.user_id, current(), card_id, command)
    task = asyncio.create_task(_make_invoice(env.maker, env.config, env.stars_bot, job))
    _tasks[card_id] = task
    task.add_done_callback(lambda done: _forget(card_id, done))


def _forget(card_id: int, done: asyncio.Task[None]) -> None:
    if _tasks.get(card_id) is done:
        del _tasks[card_id]
    if not done.cancelled() and done.exception() is not None:
        logger.error("A widget purchase task died: %r", done.exception())


async def _wait(card_id: int) -> None:
    task = _tasks.get(card_id)
    if task is not None:
        await asyncio.wait({task}, timeout=WAIT_SECONDS)


async def _resume(env: Env, card: VideoWidgetCard) -> None:
    """An accepted purchase nobody works on (the bot restarted in between) goes on."""
    if card.op_status != "accepted" or card.op_kind != "buy" or card.id in _tasks:
        return
    if not card.op_nonce or (utc_now() - (card.op_at or utc_now())).total_seconds() < RESUME_AFTER:
        return
    command = Command("c", count=card.op_count or card.count, total=card.op_total or 0)
    _launch(env, card.id, replace(command, nonce=card.op_nonce))


@dataclass(frozen=True)
class Job:
    """One invoice to make in the background: for whom, in which language, for which card."""

    user_id: int
    lang: str
    card_id: int
    command: Command


async def _make_invoice(maker: Maker, config: Settings, stars_bot: Bot | None, job: Job) -> None:
    command, user_id = job.command, job.user_id
    invoice_id: int | None = None
    with using(job.lang):
        async with maker() as session, user_lock(user_id):
            uow = Uow(session)
            try:
                payable = await quote(uow, command.count)
                if (await price_of(uow, user_id, payable)).stars != command.total:
                    raise Notice("price changed")  # never a dearer invoice than the one shown
                invoice = await open_invoice(
                    uow, config, user_id, SOURCE, command.count, "stars", stars_bot
                )
                invoice_id = invoice.id
            except Notice as notice:
                logger.info("A widget invoice was not made: %s", notice)
            except Exception as error:
                logger.exception("A widget invoice failed: %r", error)
            await uow.rollback()
            status = "done" if invoice_id is not None else "failed"
            await uow.widgets.finish(job.card_id, command.nonce, status, utc_now(), invoice_id)
            await uow.commit()


async def _make_free(env: Env, card_id: int, command: Command) -> None:
    """Gives the videos for a 100% promo code: no provider is asked, so it runs right here."""
    uow, invoice_id = env.uow, None
    async with user_lock(env.user_id):
        try:
            invoice = await open_free(uow, env.user_id, SOURCE, command.count)
            invoice_id = invoice.id
            await deliver(uow, invoice_id)
        except Notice as notice:
            logger.info("A widget free order: %s", notice)  # the job delivers a paid one later
        except SQLAlchemyError as error:
            logger.exception("A widget free order hit a database error: %r", error)
            await uow.rollback()
        order_id = None
        if invoice_id is not None:
            order_id = getattr(await uow.invoices.get(invoice_id), "order_id", None)
        status = "done" if invoice_id is not None else "failed"
        await uow.widgets.finish(card_id, command.nonce, status, utc_now(), invoice_id)
        if order_id is not None:
            await uow.widgets.link_order(card_id, order_id)
        await uow.commit()
