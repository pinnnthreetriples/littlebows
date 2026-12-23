"""Columns that hold a person's id, and what the move of a guest into a Telegram account
(web_guests.merge) does with them. Those with a foreign key to `users` or named `user_id` move by
themselves; every other one is listed here, or tests/webchat/test_guest_merge_columns.py fails."""

from sqlalchemy import delete, update

from shop_bot.db.models.discounts import PersonalDiscount
from shop_bot.db.models.shop import PromoCode
from shop_bot.repos.uow import Uow

BY_HAND = ("promo_codes.owner_id",)  # moved by `move_codes`

_ADMIN = "an admin's id: admins act in the bot, not as a guest of the site"
# No code writes the support tables. If support comes back, the client's ids must move.
_SUPPORT = "support is not in use, no code writes it"
_NOT_A_PERSON = "not a person's id"

# Integer columns that look like a person's id and stay as they are: "table.column" -> why.
NOT_MOVED = {
    "admin_actions.admin_id": _ADMIN,
    "admins.added_by": _ADMIN,
    "shop_log.admin_id": _ADMIN,
    "one_off_broadcasts.chat_id": _ADMIN,
    "one_off_broadcasts.cursor": "how far in id order a broadcast got, nobody's own data",
    # Only the stars bot's own dispatcher takes successful_payment (main.py), from Telegram: the
    # site makes only messages and button presses, and a guest's pay button opens Telegram.
    "stars_payments.payer_id": "always a Telegram account: a guest cannot pay with Stars",
    "web_guests.merged_into": "the Telegram account itself (merge refuses a guest)",
    "support_admin_reads.admin_id": _SUPPORT,
    "support_drafts.admin_id": _SUPPORT,
    "support_events.actor_id": _SUPPORT,
    "support_leases.admin_id": _SUPPORT,
    "support_messages.author_id": _SUPPORT,
    "support_messages.source_bot_id": _SUPPORT,
    "support_messages.source_chat_id": _SUPPORT,
    "support_outbox.actor_id": _SUPPORT,
    "support_outbox.recipient_id": _SUPPORT,
    "support_telegram_refs.bot_id": _SUPPORT,
    "support_telegram_refs.chat_id": _SUPPORT,
    "support_threads.assigned_admin_id": _SUPPORT,
    "game_gifts.order_id": _NOT_A_PERSON,
    "game_keys.play_id": _NOT_A_PERSON,
    "game_keys.spin_id": _NOT_A_PERSON,
    "game_plays.prize_id": _NOT_A_PERSON,
    "promo_codes.per_user": _NOT_A_PERSON,  # a limit
    "room_spins.prize_id": _NOT_A_PERSON,
    "video_peeks.size": _NOT_A_PERSON,
}


async def move_codes(uow: Uow, guest_id: int, user_id: int) -> None:
    """The guest's personal promo codes come along: a code works for its owner only. The newbie's
    discount, row and code, comes only to an account that could be given one itself
    (personal_discount.grant), so nobody gets a second. Call it before any row moves: what the
    account has is read as it was."""
    had = await uow.discounts.of(user_id) is not None or await uow.discounts.owns_a_code(user_id)
    newbie = await uow.discounts.of(guest_id)
    codes = update(PromoCode).where(PromoCode.owner_id == guest_id).values(owner_id=user_id)
    if had and newbie is not None:
        codes = codes.where(PromoCode.id != newbie.promo_id)
        stays = delete(PersonalDiscount).where(PersonalDiscount.user_id == guest_id)
        await uow.session.execute(stays)
    await uow.session.execute(codes)
