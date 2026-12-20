"""Sending the withdrawn stars to the player.

`pay_out` is the one place that knows how they get there: today it writes the payout (status «new»)
and tells the owner, whose button «Отправил» (handlers/admin/payouts.py) marks it «sent» once the
owner has sent the stars by hand. An automatic sending replaces this function's body; the game,
the texts and the window's rules (withdraw.py) do not depend on it."""

import logging

from aiogram import Bot

from shop_bot.config import Settings
from shop_bot.db.models.room import Payout
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.repos.uow import Uow
from shop_bot.services.games.antifraud import build_dossier, format_dossier
from shop_bot.services.notify import to_admins, who

logger = logging.getLogger(__name__)
SECTION = "payouts"


def sent_button(payout_id: int) -> str:
    return AdmCb(section=SECTION, action="sent", item_id=payout_id).pack()


def reject_button(payout_id: int) -> str:
    return AdmCb(section=SECTION, action="reject", item_id=payout_id).pack()


async def pay_out(
    uow: Uow, bot: Bot, config: Settings, user_id: int, amount: int, request_id: str
) -> Payout:
    """Writes the payout of `amount` stars (the caller's changes of the same transaction go with
    it: it commits) and tells the owner with an antifraud dossier."""
    payout = await uow.wallet.add_payout(user_id, amount, request_id)
    dossier = await build_dossier(uow, user_id, amount)
    await uow.commit()
    text = f"💸 Вывод звёзд\n{await who(uow, user_id)}\nСумма: ⭐ {amount}\n\n{format_dossier(dossier)}"
    buttons = [
        [
            cb("✅ Отправил", sent_button(payout.id), "success"),
            cb("🚫 Отклонить", reject_button(payout.id), "danger"),
        ]
    ]
    try:
        await to_admins(uow, bot, config, text, buttons)
    except Exception as error:
        logger.exception("Failed to notify admins about payout %s: %s", payout.id, error)
    return payout
