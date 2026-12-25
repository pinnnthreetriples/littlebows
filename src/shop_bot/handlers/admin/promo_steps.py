"""The steps of the promo-code wizard: their questions, ready buttons, and how a button's or a
typed answer becomes the value of the code's field."""

from collections.abc import Callable
from typing import Any

from shop_bot.handlers.admin.promos import wizard_cb
from shop_bot.handlers.context import Ctx
from shop_bot.keyboards.builder import cb
from shop_bot.services import promo as codes
from shop_bot.services.errors import Notice
from shop_bot.services.lifetime import utc_now
from shop_bot.services.render import BtnSpec, Rows

STEPS = ("code", "percent", "scopes", "uses", "per_user", "expiry", "summary")
# The field each step fills in (the column of the code, and the key of the draft).
FIELD_OF = {
    "code": "code",
    "percent": "percent",
    "scopes": "scopes",
    "uses": "max_uses",
    "per_user": "per_user",
    "expiry": "expires_at",
}
USES_MAX = 1_000_000
DAYS_MAX = 3650
QUESTIONS = {
    "code": "Пришлите код (3–32 знака: буквы, цифры, - и _; регистр не важен) или создайте случайный.",
    "percent": "Какая скидка?",
    "scopes": "На что действует промокод? Отметьте разделы и нажмите кнопку внизу.",
    "uses": "Сколько раз можно использовать промокод всего?",
    "per_user": "Сколько раз его может использовать один человек?",
    "expiry": "До какого времени действует промокод?",
}
ASKS = {
    "percent": "Пришлите размер скидки целым числом процентов, от 1 до 100.",
    "uses": f"Пришлите, сколько раз можно использовать промокод: число от 1 до {USES_MAX}.",
    "expiry": "Пришлите дату, до которой действует промокод, например 31.12.2026. "
    "Он действует весь этот день по времени магазина (МСК).",
}


def ready(step: str, item_id: int, options: list[tuple[str, str]]) -> list[BtnSpec]:
    return [cb(text, wizard_cb("set", item_id, f"{step}={raw}")) for text, raw in options]


def _ask_button(step: str, item_id: int, label: str) -> BtnSpec:
    return cb(label, wizard_cb("ask", item_id, step))


def _code_rows(_item_id: int, _draft: dict[str, Any]) -> Rows:
    return [[cb("🎲 Сгенерировать", wizard_cb("gen"), "success")]]


def _percent_rows(item_id: int, values: dict[str, Any]) -> Rows:
    options = [(f"{n}%", str(n)) for n in (10, 25, 50, 100) if n <= values["top"]]
    return [ready("percent", item_id, options), [_ask_button("percent", item_id, "✏️ Своя")]]


def _scopes_rows(item_id: int, values: dict[str, Any]) -> Rows:
    picked = set(values.get("scopes", []))
    rows = [
        [cb(("✅ " if key in picked else "▫️ ") + label, wizard_cb("scope", item_id, key))]
        for key, label in codes.SCOPES.items()
    ]
    done = "✅ Готово" if item_id else "➡️ Дальше"
    return [*rows, [cb(done, wizard_cb("scopes_ok", item_id))]]


def _uses_rows(item_id: int, _draft: dict[str, Any]) -> Rows:
    options = [(str(n), str(n)) for n in (1, 10, 100)] + [("∞", "inf")]
    return [ready("uses", item_id, options), [_ask_button("uses", item_id, "✏️ Своё")]]


def _per_user_rows(item_id: int, _draft: dict[str, Any]) -> Rows:
    return [ready("per_user", item_id, [("1 раз", "1"), ("∞ без ограничений", "inf")])]


def _expiry_rows(item_id: int, _draft: dict[str, Any]) -> Rows:
    days = [("1 день", "1"), ("7 дней", "7"), ("30 дней", "30")]
    return [
        [cb("Без срока", wizard_cb("set", item_id, "expiry=none"))],
        ready("expiry", item_id, days),
        [_ask_button("expiry", item_id, "📅 Дата")],
    ]


ROWS: dict[str, Callable[[int, dict[str, Any]], Rows]] = {
    "code": _code_rows,
    "percent": _percent_rows,
    "scopes": _scopes_rows,
    "uses": _uses_rows,
    "per_user": _per_user_rows,
    "expiry": _expiry_rows,
}


def count(raw: str, high: int, what: str) -> int:
    if not raw.strip().isdigit() or not 1 <= int(raw) <= high:
        raise Notice(f"{what}: целое число от 1 до {high}.")
    return int(raw)


def value_of(step: str, raw: str) -> tuple[str, Any]:
    """The field and the value that `raw` (a button's or a typed one) gives for `step`."""
    if step == "percent":
        return "percent", count(raw, 100, "Скидка")
    if step in ("uses", "per_user"):
        value = None if raw == "inf" else count(raw, USES_MAX, "Число использований")
        return FIELD_OF[step], value
    if raw == "none":
        return "expires_at", None
    days = count(raw, DAYS_MAX, "Срок в днях")
    return "expires_at", codes.expires_in(days, utc_now()).isoformat()


async def typed(ctx: Ctx, step: str, raw: str) -> tuple[str, Any]:
    if step == "expiry":
        return "expires_at", codes.parse_date(raw, ctx.config.tz, utc_now()).isoformat()
    if step != "code":
        return value_of(step, raw.strip())
    code = codes.normalize(raw)
    if not codes.valid_code(code):
        raise Notice("Код — от 3 до 32 знаков: буквы, цифры, - и _.")
    if await ctx.uow.promos.by_code(code) is not None:
        raise Notice("Такой промокод уже есть.")
    return "code", code
