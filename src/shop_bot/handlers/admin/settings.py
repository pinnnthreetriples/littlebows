import math
import re
from dataclasses import dataclass, field
from decimal import Decimal, InvalidOperation
from typing import Any

from aiogram.types import Message

from shop_bot.handlers.admin.common import (
    AdminInput,
    adm,
    finish_input,
    home,
    on_input,
    panel,
    section,
)
from shop_bot.handlers.context import Ctx
from shop_bot.handlers.ui import show
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.services.actions import normalize_url, valid_url
from shop_bot.services.errors import Notice
from shop_bot.services.pricing import parse_amounts, usd
from shop_bot.services.render import Rendered, Rows

# A referrer never earns more than half of what the referee paid: above that two accounts of one
# person turn every purchase into a big discount, and at 100% and more into free money.
REF_MAX = 50
# Telegram sells a star for about $0.013-0.02 and pays developers about $0.013: this range
# allows any real price and refuses a slipped decimal point (0.13, 13, 0.0013).
STAR_PRICE_MIN, STAR_PRICE_MAX = Decimal("0.005"), Decimal("0.05")
# CryptoBot refuses an invoice living longer than 31 days (expires_in up to 2 678 400 s), or 0 s.
INVOICE_MINUTES_MAX = 31 * 24 * 60
# The copier costs a few dollars: a slipped decimal point (400 instead of 4) is refused.
COPIER_PRICE_MAX = 100


@dataclass(frozen=True)
class Option:
    key: str
    label: str
    kind: str
    choices: dict[str, str] = field(default_factory=dict)
    note: str = ""


OPTIONS = (
    Option("cryptobot_enabled", "Пополнение через CryptoBot", "bool"),
    Option("stars_enabled", "Пополнение звёздами (Telegram Stars)", "bool"),
    Option(
        "star_price_usd",
        "Цена одной звезды, $",
        "price",
        note=(
            "Сколько долларов зачисляется за звезду, от 0.005 до 0.05. Счёт округляется вверх "
            "до целой звезды. После изменения открытые счета в звёздах закрываются."
        ),
    ),
    Option(
        "usd_rate_manual",
        "Курс рубля для цен в скобках",
        "float",
        note="Сколько рублей за доллар. Пусто — курс ЦБ РФ, обновляется раз в час.",
    ),
    Option("topup_min_usd", "Минимальное пополнение, $", "int"),
    Option(
        "topup_amounts",
        "Кнопки сумм пополнения, $",
        "amounts",
        note="Через запятую, например: 5, 10, 20, 50.",
    ),
    Option(
        "invoice_minutes",
        "Сколько минут действует счёт",
        "minutes",
        note=f"От 1 до {INVOICE_MINUTES_MAX} (31 день — предел CryptoBot).",
    ),
    Option(
        "ref_percent",
        "Процент рефереру с покупок, %",
        "percent",
        note=f"Пригласивший получает этот процент от каждой покупки своих рефералов, 0–{REF_MAX}.",
    ),
    Option(
        "copier_price_cents",
        "Цена запуска копирования канала, $",
        "cents",
        note=(
            f"Сколько долларов списывается с баланса за запуск, от 0 до {COPIER_PRICE_MAX}, "
            "например 4 или 4.50. 0 — бесплатно. Админы платят так же, как все. Если копирование не "
            "удалось запустить, деньги возвращаются."
        ),
    ),
    Option("promo_enabled", "Промокоды", "bool"),
    Option("per_page", "Товаров на странице каталога", "int"),
    Option(
        "bot_description",
        "Описание бота (до 512 символов)",
        "text",
        note="Его видят до нажатия Start.",
    ),
    Option(
        "bot_short_description",
        "Короткое описание (до 120 символов)",
        "text",
        note="Показывается в профиле бота.",
    ),
)
TEXT_LIMITS = {"bot_description": 512, "bot_short_description": 120}
BY_KEY = {o.key: o for o in OPTIONS}


def _show(option: Option, value: str) -> str:
    if option.kind == "bool":
        return "вкл" if value == "1" else "выкл"
    if option.choices:
        return option.choices.get(value, value)
    if option.kind == "cents":
        return usd(int(value)) if value.isdigit() else "—"
    return value or "—"


GROUPS = {
    "pay": (
        "💳 Пополнение баланса",
        (
            "cryptobot_enabled",
            "stars_enabled",
            "star_price_usd",
            "usd_rate_manual",
            "topup_min_usd",
            "topup_amounts",
            "invoice_minutes",
        ),
    ),
    "ref": ("👥 Рефералы и промокоды", ("ref_percent", "promo_enabled")),
    "copier": ("📥 Копирование каналов", ("copier_price_cents",)),
    "bot": ("🤖 Описание бота и каталог", ("bot_description", "bot_short_description", "per_page")),
}
GROUP_OF = {key: group for group, (_, keys) in GROUPS.items() for key in keys}


async def group_panel(ctx: Ctx, group: str) -> Rendered:
    title, keys = GROUPS[group]
    values = await ctx.uow.settings.all()
    rows: Rows = []
    for key in keys:
        o = BY_KEY[key]
        action = "toggle" if o.kind == "bool" else "edit"
        rows.append(
            [
                cb(
                    f"{o.label}: {_show(o, values.get(o.key, ''))}",
                    adm("settings", action, value=o.key),
                )
            ]
        )
    rows.append([cb("⬅️ К настройкам", adm("settings", value="groups"))])
    return panel(f"{title}. Нажмите на строку, чтобы изменить.", rows)


def groups_panel() -> Rendered:
    rows: Rows = [[cb(title, adm("settings", value=key))] for key, (title, _) in GROUPS.items()]
    rows.append([cb("🎨 Цвет и иконки кнопок — в «Тексты и кнопки»", adm("screens"))])
    rows.append([cb("⬅️ В админку", home())])
    return panel("⚙️ Настройки магазина. Выберите раздел.", rows)


@section("settings")
async def settings_section(ctx: Ctx, data: AdmCb) -> Rendered:
    option = BY_KEY.get(data.value)
    if option is not None and data.action in {"toggle", "choice", "edit"}:
        return await _change(ctx, option, data)
    group = data.value if data.value in GROUPS else GROUP_OF.get(data.value)
    return await group_panel(ctx, group) if group else groups_panel()


async def _change(ctx: Ctx, option: Option, data: AdmCb) -> Rendered:
    if option.kind == "bool":
        current = await ctx.uow.settings.get_bool(option.key)
        await ctx.uow.settings.set(option.key, "0" if current else "1")
        return await group_panel(ctx, GROUP_OF[option.key])
    if data.action == "choice":
        await ctx.uow.settings.set(option.key, list(option.choices)[data.page - 1])
        return await group_panel(ctx, GROUP_OF[option.key])
    back = [[cb("⬅️ Назад", adm("settings", value=GROUP_OF[option.key]))]]
    if option.choices:
        rows = [
            [cb(label, adm("settings", "choice", page=i, value=option.key))]
            for i, label in enumerate(option.choices.values(), start=1)
        ]
        return panel(option.label, rows + back)
    await ctx.state.set_state(AdminInput.value)
    await ctx.put(admin_input={"kind": "setting", "key": option.key})
    current = _show(option, await ctx.uow.settings.get(option.key))
    return panel(
        f"{option.label}. Сейчас: {current}\n{option.note}\nПришлите новое значение.", back
    )


def _amounts(raw: str) -> str:
    try:
        return ",".join(str(v) for v in parse_amounts(raw))
    except ValueError as error:
        raise Notice(str(error)) from error


def _whole(raw: str) -> str:
    if not raw.isdigit():
        raise Notice("Нужно целое число.")
    return raw


def _minutes(raw: str) -> str:
    if not raw.isdigit() or not 1 <= int(raw) <= INVOICE_MINUTES_MAX:
        raise Notice(f"Нужно целое число минут от 1 до {INVOICE_MINUTES_MAX} (31 день).")
    return str(int(raw))


def _percent(raw: str) -> str:
    if not raw.isdigit() or int(raw) > REF_MAX:
        raise Notice(f"Нужно целое число от 0 до {REF_MAX}.")
    return str(int(raw))


def _rate(raw: str) -> str:
    if raw in {"", "-"}:
        return ""
    value = float(raw.replace(",", "."))
    if not math.isfinite(value) or value <= 0:
        raise Notice("Нужно число больше нуля, например 92.5. Пусто или «-» — курс ЦБ РФ.")
    return str(value)


def _positive_price(raw: str) -> str:
    try:
        value = Decimal(raw.replace(",", "."))
    except InvalidOperation:
        value = Decimal(0)
    if not value.is_finite() or not STAR_PRICE_MIN <= value <= STAR_PRICE_MAX:
        raise Notice(f"Нужно число от {STAR_PRICE_MIN} до {STAR_PRICE_MAX}, например 0.013.")
    return str(value)


def _dollars_to_cents(raw: str) -> str:
    """ "4" or "4.50" dollars -> "400" or "450" cents."""
    if (
        not re.fullmatch(r"\d{1,3}([.,]\d{1,2})?", raw)
        or Decimal(raw.replace(",", ".")) > COPIER_PRICE_MAX
    ):
        raise Notice(
            f"Нужна сумма в долларах от 0 до {COPIER_PRICE_MAX}, не больше двух знаков "
            "после точки, например 4 или 4.50."
        )
    return str(int(Decimal(raw.replace(",", ".")) * 100))


PARSERS = {
    "cents": _dollars_to_cents,
    "amounts": _amounts,
    "int": _whole,
    "percent": _percent,
    "minutes": _minutes,
    "float": _rate,
    "price": _positive_price,
}


def parse_option(option: Option, raw: str) -> str:
    raw = raw.strip()
    parser = PARSERS.get(option.kind)
    if parser is not None:
        return parser(raw)
    if option.kind == "url" and raw:
        raw = normalize_url(raw)
        if not valid_url(raw):
            raise Notice("Пришлите ссылку https://…, t.me/… или @username.")
    limit = TEXT_LIMITS.get(option.key)
    if limit and len(raw) > limit:
        raise Notice(f"Слишком длинно: {len(raw)} символов, можно {limit}.")
    return raw


@on_input("setting")
async def on_setting(message: Message, ctx: Ctx, payload: dict[str, Any]) -> None:
    option = BY_KEY[str(payload["key"])]
    value = parse_option(option, message.text or "")
    if option.key == "star_price_usd" and value != await ctx.uow.settings.get(option.key):
        # An invoice keeps the stars it was issued with: none may be paid at the old price.
        await ctx.uow.topups.close_open_stars()
    await ctx.uow.settings.set(option.key, value)
    if option.key == "bot_description":
        await ctx.bot.set_my_description(description=value)
    elif option.key == "bot_short_description":
        await ctx.bot.set_my_short_description(short_description=value)
    await finish_input(ctx)
    await show(message, await group_panel(ctx, GROUP_OF[option.key]), ctx.bot)
