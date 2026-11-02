"""Automatic notification rules: their defaults and how their settings are typed and shown."""

import re
import secrets
from datetime import UTC, datetime
from zoneinfo import ZoneInfo

from shop_bot.db.models.content import Button, Screen
from shop_bot.db.models.notices import STOP_KINDS, AutoNotice
from shop_bot.repos.uow import Uow
from shop_bot.services.errors import Notice
from shop_bot.services.i18n import BASE, LANGS, catalog, mark, t, using

SCREEN_PREFIX = "notice:"
MAX_DELAY_MINUTES = 365 * 24 * 60
MAX_PROMO_HOURS = 24 * 90
STOP_LABELS = {"order": "купил товар", "copier": "запустил копировщик", "topup": "пополнил баланс"}
UNITS = {"м": 1, "мин": 1, "m": 1, "ч": 60, "час": 60, "h": 60, "д": 24 * 60, "дн": 24 * 60}
UNITS |= {"d": 24 * 60, "н": 7 * 24 * 60, "нед": 7 * 24 * 60, "w": 7 * 24 * 60}
DELAY = re.compile(r"(\d+)\s*([a-zа-я]*)")

TEXT = mark(
    "🎁 Специально для вас — скидка {discount} на первую покупку!\n\n"
    "Нажмите на промокод ниже, чтобы скопировать, и вставьте его в "
    "«Профиль → 🎟 Активация промокода» перед оплатой."
)
LINES = {
    "code_line": mark("🎟 Ваш промокод: {code}"),
    "timer_line": mark("⏳ Сгорит через: {time}"),
    "expired_line": mark("⌛️ Срок промокода истёк."),
    "used_line": mark("✅ Промокод использован. Спасибо за покупку!"),
}
BUTTONS = (
    (mark("🎟 Ввести промокод"), "sys:promo", "success"),
    ("🛍 Каталог товаров", "sys:catalog", None),
)


async def create(uow: Uow) -> AutoNotice:
    """A new rule, switched off, set up as «скидка 50% новичкам через 30 минут»."""
    key = SCREEN_PREFIX + secrets.token_hex(4)
    screen = Screen(key=key, title="Уведомление: скидка новичкам", text=TEXT, entities=[])
    screen.texts = {lang: {"text": text, "entities": []} for lang, text in translations(TEXT)}
    screen.buttons = [
        Button(
            row=row, pos=0, text=text, action=action, style=style, texts=dict(translations(text))
        )
        for row, (text, action, style) in enumerate(BUTTONS)
    ]
    uow.add(screen)
    last = max((n.sort for n in await uow.notices.all()), default=-1)
    notice = AutoNotice(
        title="Скидка новичкам", screen_key=key, stop_on=list(STOP_KINDS), sort=last + 1, **LINES
    )
    uow.add(notice)
    await uow.flush()
    return notice


def translations(text: str) -> list[tuple[str, str]]:
    """The shipped translations of a default text or button label, language by language."""
    found = []
    for lang in LANGS:
        if lang == BASE:
            continue
        with using(lang):
            label = catalog(lang)["buttons"].get(text) or t(text)
        if label != text:
            found.append((lang, label))
    return found


async def remove(uow: Uow, notice: AutoNotice) -> None:
    screen = await uow.screens.get(notice.screen_key)
    if screen is not None:
        await uow.delete(screen)
    await uow.delete(notice)
    await uow.flush()


def switch(notice: AutoNotice, now: datetime) -> None:
    """On or off. «Только новые» counts from the first switch-on, so the users who were already
    there do not get it all at once."""
    notice.enabled = not notice.enabled
    if notice.enabled and notice.audience == "new" and notice.since is None:
        notice.since = now


def set_audience(notice: AutoNotice, audience: str, now: datetime) -> None:
    notice.audience = "new" if audience == "new" else "all"
    notice.since = now if notice.audience == "new" and notice.enabled else None


def toggle_stop(notice: AutoNotice, kind: str) -> None:
    if kind in STOP_KINDS:
        stop = set(notice.stop_on)
        stop ^= {kind}
        notice.stop_on = [k for k in STOP_KINDS if k in stop]


def parse_delay(raw: str) -> int:
    """«30», «30м», «2ч», «1д 12ч», «1 нед» → minutes."""
    parts = DELAY.findall(raw.strip().lower())
    if not parts or DELAY.sub("", raw.strip().lower()).strip(" ,"):
        raise Notice("Напишите, например: 30м, 2ч, 3д или 1нед.")
    total = 0
    for number, unit in parts:
        if unit not in UNITS and unit:
            raise Notice(f"Не знаю единицу «{unit}»: пишите м, ч, д или нед.")
        total += int(number) * UNITS.get(unit, 1)
    if not 1 <= total <= MAX_DELAY_MINUTES:
        raise Notice("Задержка — от 1 минуты до 365 дней.")
    return total


def show_delay(minutes: int) -> str:
    days, rest = divmod(minutes, 24 * 60)
    hours, mins = divmod(rest, 60)
    parts = [
        f"{days} д" if days else "",
        f"{hours} ч" if hours else "",
        f"{mins} мин" if mins else "",
    ]
    return " ".join(p for p in parts if p) or "0 мин"


def local(moment: datetime, tz: ZoneInfo) -> datetime:
    """A stored UTC time in the shop's time zone, the way promo codes keep theirs."""
    return moment.replace(tzinfo=UTC).astimezone(tz).replace(tzinfo=None)


def discount_size(notice: AutoNotice) -> str:
    """The discount as the customer reads it («50%», «$5»): what {discount} stands for."""
    return f"{notice.promo_value}%" if notice.promo_kind == "percent" else f"${notice.promo_value}"


def promo_size(notice: AutoNotice) -> str:
    return "без промокода" if notice.promo_value <= 0 else discount_size(notice)


def describe(notice: AutoNotice, tz: ZoneInfo) -> str:
    """The rule in one sentence, for its admin card."""
    if notice.audience == "new":
        since = notice.since and f"{local(notice.since, tz):%d.%m.%Y %H:%M}"
        who = f"новым пользователям (пришли после {since})" if since else "новым пользователям"
    else:
        who = "всем пользователям, и тем, кто уже в базе"
    stop = " / ".join(STOP_LABELS[k] for k in notice.stop_on)
    condition = f"если человек ещё не {stop}" if stop else "без проверки покупок"
    return (
        f"Через {show_delay(notice.delay_minutes)} после первого входа в бота — {who}, "
        f"{condition}. Каждому — один раз."
    )
