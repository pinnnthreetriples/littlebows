"""Sending the withdrawn stars to the player.

`pay_out` writes the payout (status «new»), commits, and then notifies admins with an antifraud
dossier (best-effort, so a dossier failure never blocks the withdrawal). The main admin can mark
it «sent», reject & refund back to `game_stars_out`, or reject & ban once asked again."""

import logging

from aiogram import Bot

from shop_bot.config import Settings
from shop_bot.db.models.room import Payout
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.repos.uow import Uow
from shop_bot.services.games.antifraud import build_dossier, format_dossier
from shop_bot.services.games.linked import linked_block
from shop_bot.services.i18n import BASE, mark, t, using
from shop_bot.services.messenger import MessengerError, send_screen
from shop_bot.services.notify import to_admins, who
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


async def request(uow: Uow, payout: Payout) -> tuple[str, Rows]:
    """What the main admin reads about a withdrawal, with the dossier, and what they can do."""
    user_id, amount = payout.user_id, payout.amount
    dossier_block = ""
    try:
        dossier_block = f"\n\n{format_dossier(await build_dossier(uow, user_id, amount))}"
        dossier_block += await linked_block(uow, user_id)
    except Exception as error:
        logger.exception("Failed to build antifraud dossier for payout %s: %s", payout.id, error)
    text = f"💸 Вывод звёзд\n{await who(uow, user_id)}\nСумма: ⭐ {amount}{dossier_block}"
    rows: Rows = [
        [cb("✅ Отправил", sent_button(payout.id), "success")],
        [
            cb("↩️ Вернуть ⭐", reject_button(payout.id)),
            cb("⛔ Отклонить и бан", ban_button(payout.id), "danger"),
        ],
    ]
    return text, rows


async def pay_out(
    uow: Uow, bot: Bot, config: Settings, user_id: int, amount: int, request_id: str
) -> Payout:
    """Writes the payout of `amount` stars, commits first, then notifies admins with a dossier."""
    payout = await uow.wallet.add_payout(user_id, amount, request_id)
    await uow.commit()
    text, buttons = await request(uow, payout)
    try:
        await to_admins(uow, bot, config, text, buttons, others=OTHERS)
    except Exception as error:
        logger.exception("Failed to notify admins about payout %s: %s", payout.id, error)
    return payout
