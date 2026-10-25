import secrets
from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import datetime
from typing import Any

from shop_bot.db.models.shop import PromoCode
from shop_bot.services.pricing import CENTS, usd


@dataclass(frozen=True)
class Field:
    name: str
    label: str
    kind: str = "str"
    choices: dict[str, str] = field(default_factory=dict)
    hint: str = ""


@dataclass(frozen=True)
class Spec:
    key: str
    title: str
    model: type
    fields: tuple[Field, ...]
    label: Callable[[Any], str]
    defaults: Callable[[], dict[str, Any]]
    toggle: str | None = None
    order: str | None = "sort"


def parse_value(f: Field, raw: str) -> Any:
    raw = raw.strip()
    if f.kind == "int":
        return int(raw.replace(" ", ""))
    if f.kind == "optint":
        return None if raw in {"", "-", "—"} else int(raw.replace(" ", ""))
    if f.kind == "optdate":
        return None if raw in {"", "-", "—"} else datetime.strptime(raw, "%d.%m.%Y")
    if not raw:
        raise ValueError("empty")
    return raw[:500]


def show_value(f: Field, value: Any) -> str:
    if f.choices and value is None:
        return f.choices.get("", "—")
    if value is None:
        return "—"
    if f.choices:
        return f.choices.get(str(value), str(value))
    if isinstance(value, datetime):
        return f"{value:%d.%m.%Y}"
    return str(value)


def _promo_label(p: PromoCode) -> str:
    size = f"{p.value}%" if p.kind == "percent" else usd(p.value * CENTS)
    return f"{p.code} · {size} · {p.uses} исп." + ("" if p.active else " (выкл)")


SPECS: dict[str, Spec] = {
    "promo": Spec(
        "promo",
        "Промокоды",
        PromoCode,
        (
            Field("code", "Код"),
            Field("kind", "Тип скидки", "choice", {"percent": "процент", "fixed": "сумма в $"}),
            Field("value", "Размер скидки", "int", hint="Процент или целое число долларов."),
            Field("max_uses", "Лимит использований", "optint", hint="Пусто — без лимита."),
            Field("expires_at", "Действует до", "optdate", hint="ДД.ММ.ГГГГ, пусто — бессрочно."),
        ),
        label=_promo_label,
        defaults=lambda: {
            # Guessing 8 random hex digits is hopeless; the code starts off until the admin
            # sets it up and switches it on.
            "code": "NEW" + secrets.token_hex(4).upper(),
            "kind": "percent",
            "value": 10,
            "active": False,
        },
        toggle="active",
        order=None,
    ),
}
