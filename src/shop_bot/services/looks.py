from dataclasses import replace

from shop_bot.repos.uow import Uow
from shop_bot.services.render import BLANK, Rendered

LOOKS: dict[str, str] = {
    "items": "Все товары в списке",
    "pager_prev": "Стрелка влево",
    "pager_count": "Номер страницы (1 / 2)",
    "pager_next": "Стрелка вправо",
    "orders": "Заказы в истории",
    "amounts": "Суммы пополнения",
    "pay_go": "Перейти к оплате",
    "pay_check": "Проверить оплату",
    "pay_new": "Создать новый счёт",
    "pay_back": "Другой способ пополнения",
    "pay_resume": "Продолжить оплату счёта",
    "pay_cancel": "Отменить счета и создать новый",
}
LOOK_SCREENS: dict[str, tuple[str, ...]] = {
    "items": ("catalog",),
    "pager_prev": ("catalog", "balance_history"),
    "pager_count": ("catalog", "balance_history"),
    "pager_next": ("catalog", "balance_history"),
    "orders": ("orders",),
    "amounts": ("topup_amount",),
    "pay_go": ("topup_invoice",),
    "pay_check": ("topup_invoice",),
    "pay_new": ("topup_invoice",),
    "pay_back": ("topup_invoice",),
    "pay_resume": ("topup_invoice",),
    "pay_cancel": ("topup_invoice",),
}
DEFAULT_STYLES = {
    "pay_go": "success",
    "pay_new": "success",
    "pay_resume": "success",
    "pay_cancel": "danger",
}
DEFAULT_TEXTS = {"pager_prev": "◀️", "pager_next": "▶️"}
FALLBACK = {"pager_prev": "pager", "pager_count": "pager", "pager_next": "pager"}
SLOT_LOOKS = {"items": "items", "orders": "orders", "amounts": "amounts"}


def style_key(look: str) -> str:
    return f"look_style:{look}"


def icon_key(look: str) -> str:
    return f"look_icon:{look}"


def text_key(look: str) -> str:
    return f"look_text:{look}"


def _get(settings: dict[str, str], key_of, look: str) -> str | None:
    value = settings.get(key_of(look))
    if value is None and look in FALLBACK:
        value = settings.get(key_of(FALLBACK[look]))
    return value


def resolve(settings: dict[str, str], look: str) -> tuple[str | None, str | None]:
    style = _get(settings, style_key, look)
    if style is None:
        style = DEFAULT_STYLES.get(look, "")
    return style or None, _get(settings, icon_key, look) or None


def look_text(settings: dict[str, str], look: str) -> str | None:
    custom = settings.get(text_key(look))
    if custom:
        return custom
    if look in DEFAULT_TEXTS and resolve(settings, look)[1]:
        return BLANK
    return DEFAULT_TEXTS.get(look)


async def apply_looks(uow: Uow, screen: Rendered) -> Rendered:
    if not any(spec.look for row in screen.rows for spec in row):
        return screen
    settings = await uow.settings.all()
    rows = []
    for row in screen.rows:
        new_row = []
        for spec in row:
            if spec.look:
                style, icon = resolve(settings, spec.look)
                text = look_text(settings, spec.look) or spec.text
                spec = replace(spec, text=text, style=spec.style or style, icon=spec.icon or icon)
            new_row.append(spec)
        rows.append(new_row)
    screen.rows = rows
    return screen
