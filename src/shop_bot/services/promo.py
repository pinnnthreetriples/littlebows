import math
from datetime import datetime

from shop_bot.db.models.shop import PromoCode, User
from shop_bot.repos.uow import Uow
from shop_bot.services import throttle
from shop_bot.services.errors import Notice
from shop_bot.services.i18n import t
from shop_bot.services.pricing import CENTS, Promo, usd

CODE_MAX_LEN = 32  # promo_codes.code and users.promo_code are String(32)
MAX_WRONG = 5
LOCK_SECONDS = 600


async def check_code(uow: Uow, code: str, user_id: int, now: datetime) -> Promo:
    if not await uow.settings.get_bool("promo_enabled"):
        raise Notice(t("Промокоды сейчас не принимаются."))
    promo = await uow.promos.by_code(code)
    if promo is None or not promo.active or promo.owner_id not in (None, user_id):
        raise Notice(t("Такого промокода нет."))
    if _expired(promo, now):
        raise Notice(t("Срок действия промокода истёк."))
    if promo.max_uses is not None and promo.uses >= promo.max_uses:
        raise Notice(t("Промокод закончился."))
    if await uow.promos.used_by(promo.code, user_id):
        raise Notice(t("Вы уже использовали этот промокод."))
    return Promo(code=promo.code, kind=promo.kind, value=promo.value)


def _expired(promo: PromoCode, now: datetime) -> bool:
    if promo.expires_at is None:
        return False
    if promo.owner_id is not None:  # a personal code ends to the minute
        return now >= promo.expires_at
    return promo.expires_at.date() < now.date()  # a code made by hand lasts its whole last day


async def active_promo(uow: Uow, code: str | None, user_id: int, now: datetime) -> Promo | None:
    if not code:
        return None
    try:
        return await check_code(uow, code, user_id, now)
    except Notice:
        return None


async def activate(uow: Uow, user: User, code: str, now: datetime) -> Promo:
    """Wrong codes in a row lock the input for a while, so codes cannot be guessed."""
    left = throttle.locked_for("promo", user.id, MAX_WRONG, LOCK_SECONDS)
    if left:
        raise Notice(
            f"Слишком много неверных попыток. Попробуйте через {math.ceil(left / 60)} мин."
        )
    try:
        promo = await check_code(uow, code, user.id, now)
    except Notice:
        throttle.failed("promo", user.id)
        raise
    throttle.succeeded("promo", user.id)
    user.promo_code = promo.code
    await uow.commit()
    return promo


def check_code_length(code: str) -> None:
    if len(code) > CODE_MAX_LEN:
        raise Notice(f"Промокод — не длиннее {CODE_MAX_LEN} символов, сейчас {len(code)}.")


def check_discount(kind: str, value: int) -> None:
    if value <= 0:
        raise Notice("Скидка должна быть больше нуля.")
    if kind == "percent" and value > 100:
        raise Notice("Процент скидки — не больше 100.")


def promo_label(promo: Promo) -> str:
    size = f"{promo.value}%" if promo.kind == "percent" else usd(promo.value * CENTS)
    return t("{code} (скидка {size})", code=promo.code, size=size)
