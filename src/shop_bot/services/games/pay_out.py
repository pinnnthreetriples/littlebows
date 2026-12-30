"""Sending the withdrawn stars to the player.

`pay_out` writes the payout (status «new») and the request to the admins in one commit, and then
sends the request with an antifraud dossier (best-effort, so a dossier failure never blocks the
withdrawal; a request nobody got is sent by the job: services/admin_alerts.py). The main admin can mark
it «sent», reject & refund back to `game_stars_out`, or reject & ban once asked again. One stopped by
a refund of the player's payment (services/stars_refund.py) can only be rejected, or marked as sent
before the refund came («Уже отправил»); a large top-up that Telegram may still take back is told with
the day to wait for (`warnings`).

The player hears once, after its commit, that the stars were sent or returned (`notified_at`); a message
Telegram did not take is sent again by the job (`tell_payouts`), as the goods' one is (services/fulfil.py)."""

import logging
from collections.abc import Sequence
from zoneinfo import ZoneInfo

from aiogram import Bot

from shop_bot.config import Settings
from shop_bot.db.models.room import Payout
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.repos.uow import Uow
from shop_bot.services import admin_alerts
from shop_bot.services.fulfil import ANNOUNCE_WINDOW
from shop_bot.services.games.antifraud import build_dossier, format_dossier, wait_until
from shop_bot.services.games.linked import linked_block
from shop_bot.services.i18n import BASE, mark, t, using
from shop_bot.services.lifetime import utc_now
from shop_bot.services.messenger import SendFailed, Unreachable, send_screen
from shop_bot.services.notify import who
from shop_bot.services.promo import localize
from shop_bot.services.render import Rendered, Rows

logger = logging.getLogger(__name__)
SECTION = "payouts"
OTHERS = "Звёзды отправляет главный админ."  # what the other admins read instead of the buttons
HELD = "⛔ Остановлено: Telegram вернул деньги за платёж игрока. Не отправляйте звёзды."
WAIT = "⏳ Крупное пополнение: лучше отправить после {day:%d.%m}."
DOSSIER_UNAVAILABLE = "⚠️ Досье антифрода недоступно — проверьте игрока вручную."
REFUNDED_NOTICE = mark("Заявка на вывод {amount} ⭐ отклонена — звёзды возвращены на игровой счёт.")
SENT_NOTICE = mark("✅ Вывод {amount} ⭐ одобрен — звёзды отправлены.")
_telling: set[int] = set()  # payouts whose player is being told right now


def sent_button(payout_id: int) -> str:
    return AdmCb(section=SECTION, action="sent", item_id=payout_id).pack()


def already_button(payout_id: int) -> str:
    """Of a stopped withdrawal: its stars had been sent by hand before the refund came."""
    return AdmCb(section=SECTION, action="already", item_id=payout_id).pack()


def reject_button(payout_id: int) -> str:
    return AdmCb(section=SECTION, action="reject", item_id=payout_id).pack()


def ban_button(payout_id: int) -> str:
    """Only asks: the ban is under the question's own button (handlers/admin/payouts.py)."""
    return AdmCb(section=SECTION, action="ban", item_id=payout_id).pack()


async def notify_handled(uow: Uow, bot: Bot, payout_id: int) -> None:
    """Informs the player, once, that a withdrawal was sent, or returned to their balance; a send
    that failed for a passing reason is tried again by `tell_payouts`."""
    if payout_id in _telling:  # the job comes every 30 seconds, also in the middle of a send
        return
    _telling.add(payout_id)
    try:
        await _notify_handled(uow, bot, payout_id)
    finally:
        _telling.discard(payout_id)


async def _notify_handled(uow: Uow, bot: Bot, payout_id: int) -> None:
    payout = await uow.wallet.payout(payout_id)
    if payout is None:
        return
    await uow.refresh(payout)  # loaded before another send ended, it would look untold
    if payout.notified_at is not None:
        return
    user_id, amount = payout.user_id, payout.amount
    notice = SENT_NOTICE if payout.status == "sent" else REFUNDED_NOTICE
    user = await uow.users.get(user_id)
    lang = user.lang if user is not None and user.lang else BASE
    await uow.commit()  # no connection is held while Telegram answers
    try:
        with using(lang):
            await send_screen(bot, user_id, Rendered(text=t(notice, amount=amount)))
    except Unreachable as error:  # the player blocked the bot: no point in retrying
        logger.info("Payout %s: the player cannot be reached: %s", payout_id, error)
    except (SendFailed, OSError) as error:
        logger.warning("Failed to notify %s about payout: %s", user_id, error)
        return
    payout.notified_at = utc_now()
    await uow.commit()


async def tell_payouts(uow: Uow, bot: Bot) -> None:
    """The job's step: every message about a sent or returned withdrawal not sent yet."""
    for payout_id in await uow.payout_lists.untold(utc_now() - ANNOUNCE_WINDOW):
        try:
            await notify_handled(uow, bot, payout_id)
        except Exception:  # one broken message never stops the others
            logger.exception("Payout %s: the job failed to tell the player", payout_id)
            await uow.rollback()


async def _request_text(uow: Uow, payout: Payout) -> str:
    return f"💸 Вывод звёзд\n{await who(uow, payout.user_id)}\nСумма: ⭐ {payout.amount}"


def _request_buttons(payout: Payout) -> Rows:
    sent = [cb("✅ Отправил", sent_button(payout.id), "success")]
    rejected = [
        cb("↩️ Вернуть ⭐", reject_button(payout.id)),
        cb("⛔ Отклонить и бан", ban_button(payout.id), "danger"),
    ]
    if payout.held_at is not None:
        return [rejected, [cb("✅ Уже отправил", already_button(payout.id))]]
    return [sent, rejected]


async def warnings(uow: Uow, payouts: Sequence[Payout], tz: ZoneInfo) -> dict[int, str]:
    """What the main admin has to know before sending any of the waiting `payouts`, by payout id."""
    users = {payout.user_id for payout in payouts if payout.held_at is None}
    until = await wait_until(uow, users, utc_now())
    found = {
        payout.id: WAIT.format(day=localize(until[payout.user_id], tz))
        for payout in payouts
        if payout.user_id in until
    }
    return found | {payout.id: HELD for payout in payouts if payout.held_at is not None}


async def request(uow: Uow, payout: Payout, tz: ZoneInfo) -> tuple[str, Rows]:
    """What the main admin reads about a withdrawal, with the dossier, and what they can do."""
    await uow.refresh(payout)  # a refund may have stopped it since it was loaded
    text = await _request_text(uow, payout)
    try:
        for warning in (await warnings(uow, [payout], tz)).values():
            text += f"\n{warning}"
    except Exception as error:
        logger.exception("Failed to build payout warnings for payout %s: %s", payout.id, error)
    try:
        text += f"\n\n{format_dossier(await build_dossier(uow, payout.user_id))}"
        text += await linked_block(uow, payout.user_id)
    except Exception as error:
        logger.exception("Failed to build antifraud dossier for payout %s: %s", payout.id, error)
        text += f"\n\n{DOSSIER_UNAVAILABLE}"
    return text, _request_buttons(payout)


async def pay_out(
    uow: Uow, bot: Bot, config: Settings, user_id: int, amount: int, request_id: str
) -> Payout:
    """Writes the payout of `amount` stars with its request to the admins, commits first, then
    sends the request with a dossier."""
    payout = await uow.wallet.add_payout(user_id, amount, request_id)
    await uow.finance.snapshot(payout)
    # Still without the dossier: that one may fail, and the player's writer lock is held here.
    text, buttons = await _request_text(uow, payout), _request_buttons(payout)
    alert = await admin_alerts.keep(uow, text, buttons, others=OTHERS)
    await uow.commit()
    try:
        alert.text, _ = await request(uow, payout, config.tz)  # `send` saves it before it sends
        await admin_alerts.send(uow, bot, config, alert)
    except Exception as error:
        logger.exception("Failed to notify admins about payout %s: %s", payout.id, error)
    return payout
