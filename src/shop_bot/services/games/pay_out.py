"""Sending the withdrawn stars to the player.

`pay_out` writes the payout (status «new») and the request to the admins in one commit, and then
sends the request with an antifraud dossier (best-effort, so a dossier failure never blocks the
withdrawal; a request nobody got is sent by the job: services/admin_alerts.py). The main admin can mark
it «sent», reject & refund back to `game_stars_out`, or reject & ban once asked again."""

import logging

from aiogram import Bot

from shop_bot.config import Settings
from shop_bot.db.models.room import Payout
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.repos.uow import Uow
from shop_bot.services import admin_alerts
from shop_bot.services.games.antifraud import build_dossier, format_dossier
from shop_bot.services.i18n import BASE, mark, t, using
from shop_bot.services.messenger import MessengerError, send_screen
from shop_bot.services.notify import who
from shop_bot.services.render import Rendered, Rows

logger = logging.getLogger(__name__)
SECTION = "payouts"
OTHERS = "Звёзды отправляет главный админ."  # what the other admins read instead of the buttons
REFUNDED_NOTICE = mark("Заявка на вывод {amount} ⭐ отклонена — звёзды возвращены на игровой счёт.")


def sent_button(payout_id: int) -> str:
    return AdmCb(section=SECTION, action="sent", item_id=payout_id).pack()


def reject_button(payout_id: int) -> str:
    return AdmCb(section=SECTION, action="reject", item_id=payout_id).pack()


def ban_button(payout_id: int) -> str:
    """Only asks: the ban is under the question's own button (handlers/admin/payouts.py)."""
    return AdmCb(section=SECTION, action="ban", item_id=payout_id).pack()


async def notify_refunded(uow: Uow, bot: Bot, user_id: int, amount: int) -> None:
    """Informs the player that a rejected withdrawal was returned to their balance."""
    user = await uow.users.get(user_id)
    lang = user.lang if user is not None and user.lang else BASE
    await uow.commit()  # no connection is held while Telegram answers
    try:
        with using(lang):
            await send_screen(bot, user_id, Rendered(text=t(REFUNDED_NOTICE, amount=amount)))
    except (MessengerError, OSError) as error:
        logger.warning("Failed to notify %s about refunded payout: %s", user_id, error)


async def _request_text(uow: Uow, payout: Payout) -> str:
    return f"💸 Вывод звёзд\n{await who(uow, payout.user_id)}\nСумма: ⭐ {payout.amount}"


def _request_buttons(payout_id: int) -> Rows:
    return [
        [cb("✅ Отправил", sent_button(payout_id), "success")],
        [
            cb("↩️ Вернуть ⭐", reject_button(payout_id)),
            cb("⛔ Отклонить и бан", ban_button(payout_id), "danger"),
        ],
    ]


async def request(uow: Uow, payout: Payout) -> tuple[str, Rows]:
    """What the main admin reads about a withdrawal, with the dossier, and what they can do."""
    dossier_block = ""
    try:
        dossier = await build_dossier(uow, payout.user_id, payout.amount)
        dossier_block = f"\n\n{format_dossier(dossier)}"
    except Exception as error:
        logger.exception("Failed to build antifraud dossier for payout %s: %s", payout.id, error)
    return f"{await _request_text(uow, payout)}{dossier_block}", _request_buttons(payout.id)


async def pay_out(
    uow: Uow, bot: Bot, config: Settings, user_id: int, amount: int, request_id: str
) -> Payout:
    """Writes the payout of `amount` stars with its request to the admins, commits first, then
    sends the request with a dossier."""
    payout = await uow.wallet.add_payout(user_id, amount, request_id)
    # Still without the dossier: that one may fail, and the player's writer lock is held here.
    text, buttons = await _request_text(uow, payout), _request_buttons(payout.id)
    alert = await admin_alerts.keep(uow, text, buttons, others=OTHERS)
    await uow.commit()
    try:
        alert.text, _ = await request(uow, payout)  # `send` saves it before it sends
        await admin_alerts.send(uow, bot, config, alert)
    except Exception as error:
        logger.exception("Failed to notify admins about payout %s: %s", payout.id, error)
    return payout
