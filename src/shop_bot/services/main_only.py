"""What only the main admin does (owner, 2026-12-23): the payouts, the prices, the ways to pay, the
copy of the database, a discount over 50%, the odds of «Барабаны» and its switches, the answer about
linked accounts, and what was theirs before: the admins, the bots for stars, the cloud account, the
premium offers. Since 2026-12-24 also the games' gifts and the withdrawal's terms.

This table is the one place that decides. The dispatcher of the sections (handlers/admin/menu.py)
and the one of the typed answers (handlers/admin/common.py) ask it before a handler runs, so an old
button and an answer to an old question are refused too; the Mini App's editor asks `require`.
A new section or typed answer goes either here or into the lists
of tests/handlers/test_main_only_table.py."""

import logging
from collections.abc import Mapping

from shop_bot.config import Settings
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.services import admins
from shop_bot.services.errors import Notice

logger = logging.getLogger(__name__)
PAYOUTS = "Выплатами звёзд занимается только главный админ."
LINKED = "Что делать со связанными аккаунтами, решает только главный админ."
PRICES = "Цены меняет только главный админ."
TERMS = "Подарки и условия вывода меняет только главный админ."
PAYMENT = "Способы оплаты меняет только главный админ."
BACKUP = "Резервную копию скачивает только главный админ."
STARS_BOT = "Бота для оплаты звёздами меняет только главный админ."
STARS_POOL = "Обойму ботов для звёзд меняет только главный админ."
CLOUD = "Аккаунт Облака меняет только главный админ."
DELETER = "Аккаунт для удаления видео настраивает только главный админ."
PREMIUM = "Выпуски меняет только главный админ."
PREMIUM_SALES = "Продажи премиума переключает только главный админ."
REFUNDS = "Отмечать возвраты обработанными может только главный админ."
REELS = "Барабаны меняет только главный админ."
DISCOUNT = "Скидку больше 50% даёт только главный админ."
STAFF = "Сотрудниками, ссылками и расчётом ЗП управляет только главный админ."
DISCOUNT_FOR_ALL = 50  # the percent any admin may give with a promo code or a prize

# A section of the panel -> the refusal of all of it, or of these actions only.
SECTIONS: dict[str, str | dict[str, str]] = {
    "payouts": PAYOUTS,
    "linked": LINKED,
    "backup": BACKUP,
    "starspool": STARS_POOL,
    "cloud": CLOUD,
    "admins": admins.MAIN_ONLY,
    "staff": STAFF,
    "staff_lnk": STAFF,
    "settings": {"stars_bot": STARS_BOT},  # and the actions on a key of SETTINGS
    "video_prices": {"set": PRICES},
    "tariffs": {"stars": PRICES, "cents": PRICES},
    "games": {
        **dict.fromkeys(("price_stars", "price_usd", "chests_price", "chests_set"), PRICES),
        "account": PAYMENT,
    },
    "videos": {"premium_on": PREMIUM_SALES, "premium_off": PREMIUM_SALES},
    "premium": {
        **dict.fromkeys(("name", "text", "stars", "cents", "stock", "more"), PREMIUM),
        **dict.fromkeys(("media", "mdrop", "mspoiler", "mabove"), PREMIUM),
        **dict.fromkeys(("publish_ask", "publish", "hide", "soldout", "restore"), PREMIUM),
        "handled": REFUNDS,
    },
    # everything of «Барабаны» but looking: «list», «item» and «stats»
    "reels": {
        **dict.fromkeys(("switch", "gears", "set", "add", "akind", "asymbol", "ashape"), REELS),
        **dict.fromkeys(("amount", "kind", "kindto", "symbol", "symbolto"), REELS),
        **dict.fromkeys(("shape", "shapeto", "weight", "paid", "del", "delok"), REELS),
    },
}
# The kind of a typed answer (`on_input`) -> its refusal.
INPUTS: dict[str, str] = {
    "stars_token": STARS_BOT,
    "stars_limit": STARS_POOL,
    "stars_pool_token": STARS_POOL,
    "cloud_login": CLOUD,
    "cloud_password": CLOUD,
    "admin_add": admins.MAIN_ONLY,
    "video_setting": PRICES,
    "try_price_stars": PRICES,
    "try_price_usd": PRICES,
    "tariff_stars": PRICES,
    "tariff_cents": PRICES,
    "premium_name": PREMIUM,
    "premium_text": PREMIUM,
    "premium_stars": PREMIUM,
    "premium_cents": PREMIUM,
    "premium_stock": PREMIUM,
    "premium_more": PREMIUM,
    "premium_media": PREMIUM,
    "reel_amount": REELS,
    "reel_weight": REELS,
    "reel_setting": REELS,
    "reel_new_amount": REELS,
    "reel_new_weight": REELS,
    "reel_new_paid": REELS,
    **dict.fromkeys(
        (
            "staff_add",
            "staff_tg",
            "staff_rate_shop",
            "staff_rate_games",
            "staff_hold",
            "staff_chold",
            "staff_window",
            "staff_link_add",
            "staff_payout",
            "staff_adjust",
            "staff_fx",
        ),
        STAFF,
    ),
}
# A setting changed in «⚙️ Настройки» (by a button or a typed answer) -> its refusal.
SETTINGS: dict[str, str] = dict.fromkeys(
    ("cryptobot_enabled", "stars_enabled", "invoice_minutes"), PAYMENT
)


def of_press(data: AdmCb) -> str | None:
    """Why only the main admin may press this button; None: every admin may."""
    rule = SECTIONS.get(data.section)
    if isinstance(rule, str):
        return rule
    if data.section == "settings" and data.action != "list" and data.value in SETTINGS:
        return SETTINGS[data.value]
    return rule.get(data.action) if rule else None


def of_input(payload: Mapping[str, object]) -> str | None:
    """Why only the main admin may answer this question; None: every admin may."""
    kind = str(payload.get("kind"))
    return SETTINGS.get(str(payload.get("key"))) if kind == "setting" else INPUTS.get(kind)


def require(config: Settings, user_id: int, refusal: str | None) -> None:
    if refusal and not admins.is_main(config, user_id):
        logger.info("Admin %s was refused: %s", user_id, refusal)
        raise Notice(refusal)


def top_discount(config: Settings, user_id: int) -> int:
    """The biggest discount of a promo code or a prize this admin may give."""
    return 100 if admins.is_main(config, user_id) else DISCOUNT_FOR_ALL


def require_discount(config: Settings, user_id: int, percent: int | None) -> None:
    if (percent or 0) > top_discount(config, user_id):
        raise Notice(DISCOUNT)
