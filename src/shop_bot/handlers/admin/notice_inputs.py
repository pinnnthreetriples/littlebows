"""Typed settings of an automatic notification: what each asks for and how it is checked."""

import re
from collections.abc import Callable
from dataclasses import dataclass
from typing import Any

from shop_bot.db.models.notices import AutoNotice
from shop_bot.handlers.admin.common import AdminInput, adm, panel
from shop_bot.handlers.context import Ctx
from shop_bot.keyboards.builder import cb
from shop_bot.services import main_only
from shop_bot.services.errors import Notice
from shop_bot.services.notices import rules
from shop_bot.services.notices.lines import line_text
from shop_bot.services.notices.ticker import MAX_FAST_MINUTES
from shop_bot.services.render import Rendered

PREFIX = re.compile(r"[A-Z0-9_-]{0,16}")
LINE_MAX = 300
PREMIUM = " Премиум-эмодзи, жирный и курсив сохранятся."


@dataclass(frozen=True)
class NoticeField:
    label: str
    prompt: str
    parse: Callable[[str, AutoNotice], Any]
    attr: str


def _title(raw: str, _n: AutoNotice) -> str:
    if not raw.strip() or len(raw.strip()) > 64:
        raise Notice("Название — от 1 до 64 символов.")
    return raw.strip()


def _discount(raw: str, _n: AutoNotice) -> int:
    value = int(raw.strip().rstrip("% ").replace(" ", ""))
    if not 0 <= value <= 100:
        raise Notice("Скидка — от 1 до 100 процентов; 0 — уведомление без промокода.")
    return value


def _hours(raw: str, _n: AutoNotice) -> int:
    hours = int(raw.strip().rstrip("чh ").replace(" ", ""))
    if not 1 <= hours <= rules.MAX_PROMO_HOURS:
        raise Notice(f"Срок — от 1 до {rules.MAX_PROMO_HOURS} часов.")
    return hours


def _prefix(raw: str, _n: AutoNotice) -> str:
    prefix = "" if raw.strip() in {"-", "—"} else raw.strip().upper()
    if not PREFIX.fullmatch(prefix):
        raise Notice("Только латинские буквы, цифры, - и _, до 16 знаков.")
    return prefix


def _fast(raw: str, _n: AutoNotice) -> int:
    minutes = int(raw.strip().rstrip("мm ").replace(" ", ""))
    if not 0 <= minutes <= MAX_FAST_MINUTES:
        raise Notice(f"От 0 до {MAX_FAST_MINUTES} минут; 0 — секунды в это время не идут.")
    return minutes


def _line(placeholder: str | None) -> Callable[[str, AutoNotice], str]:
    def parse(raw: str, _n: AutoNotice) -> str:
        line = raw.strip()
        if not line or len(line) > LINE_MAX:
            raise Notice(f"Строка — от 1 до {LINE_MAX} символов.")
        if placeholder and placeholder not in line:
            raise Notice(f"В строке должно быть {placeholder}.")
        return raw  # as typed: its formatting points into this exact text

    return parse


FIELDS: dict[str, NoticeField] = {
    "title": NoticeField("Название", "Название для вас, клиенты его не видят.", _title, "title"),
    "delay": NoticeField(
        "Через сколько",
        "Через сколько после первого входа в бота прислать уведомление? "
        "Например: 30м, 40м, 2ч, 1д, 7д или 1нед.",
        lambda raw, _n: rules.parse_delay(raw),
        "delay_minutes",
    ),
    "promo_value": NoticeField(
        "Скидка",
        "Размер скидки по промокоду в процентах, от 1 до 100. 0 — уведомление без промокода.",
        _discount,
        "promo_value",
    ),
    "promo_hours": NoticeField(
        "Срок промокода",
        "Через сколько часов промокод сгорает? Например: 24.",
        _hours,
        "promo_hours",
    ),
    "prefix": NoticeField(
        "Начало кода",
        "С чего начинается промокод, дальше бот допишет 6 случайных знаков. "
        "Например: NEW → NEW7K2QXP. «-» — без начала.",
        _prefix,
        "promo_prefix",
    ),
    "fast_first": NoticeField(
        "Секунды после прихода",
        "Сколько минут после прихода уведомления таймер идёт каждую секунду (0–60). "
        "Дальше цифры меняются раз в минуту: чаще Telegram не даёт править сообщения.",
        _fast,
        "fast_first",
    ),
    "fast_last": NoticeField(
        "Секунды перед сгоранием",
        "Сколько последних минут перед сгоранием промокода таймер идёт каждую секунду (0–60).",
        _fast,
        "fast_last",
    ),
    "code_line": NoticeField(
        "Строка с кодом", "Строка с промокодом." + PREMIUM, _line("{code}"), "code_line"
    ),
    "timer_line": NoticeField(
        "Строка таймера", "Строка с таймером." + PREMIUM, _line("{time}"), "timer_line"
    ),
    "expired_line": NoticeField(
        "Когда сгорел",
        "Что написать, когда промокод сгорел." + PREMIUM,
        _line(None),
        "expired_line",
    ),
    "used_line": NoticeField(
        "Когда использован",
        "Что написать, когда промокодом уже воспользовались." + PREMIUM,
        _line(None),
        "used_line",
    ),
}


async def ask_field(ctx: Ctx, notice: AutoNotice, name: str) -> Rendered:
    field = FIELDS.get(name)
    if field is None:
        raise Notice("Поле не найдено.")
    current = getattr(notice, field.attr)
    if name == "delay":
        current = rules.show_delay(current)
    elif field.attr in rules.LINES:
        current = line_text(notice, field.attr)[0]  # in the language the admin edits in
    await ctx.state.set_state(AdminInput.value)
    await ctx.put(admin_input={"kind": "notice_field", "field": name, "item_id": notice.id})
    back = adm("notices", "item", notice.id)
    text = f"{field.label}. Сейчас: {current}\n\n{field.prompt}"
    if name == "promo_value" and main_only.top_discount(ctx.config, ctx.user_id) < 100:
        text = f"{text}\n{main_only.DISCOUNT}"
    return panel(text, [[cb("Отмена", back)]])
