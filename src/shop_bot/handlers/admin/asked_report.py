"""«📊 Статистика → 🎮 Игры → 🧾 Счета и игроки»: where invoices are asked for and paid, the refused
withdrawals, the plays after a reminder, who blocked the bot (services/games/asked_report.py). The
newcomers are the funnel's and the owner's edits the journal's: this screen only leads there."""

from datetime import UTC, datetime
from zoneinfo import ZoneInfo

from shop_bot.handlers.admin.common import adm, panel, section
from shop_bot.handlers.admin.game_report import REPORT_PERIODS, days_of, known_period
from shop_bot.handlers.admin.game_report_text import listed
from shop_bot.handlers.admin.journal import journal_cb
from shop_bot.handlers.admin.reels_common import percent
from shop_bot.handlers.admin.stats import PERIODS, drill, money
from shop_bot.handlers.admin.stats_funnel import KINDS
from shop_bot.handlers.admin.stats_picture import counted_frame
from shop_bot.handlers.context import Ctx
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.services import admins
from shop_bot.services.funnel import local_day
from shop_bot.services.games.asked_report import AskedReport, Place, report
from shop_bot.services.places import GAME_PLACES, SITE
from shop_bot.services.render import BtnSpec, Rendered, Rows

SECTION = "st_ask"
REFUSALS = {
    "not_ready": "срок вывода не вышел",
    "below_min": "звёзд меньше минимума",
    "deposit_required": "ничего не покупал",
    "wager_required": "мало сыграл на купленное",
    "refused": "другой отказ",
    "failed": "ошибка сервера",
}
SCOPE = "Без админов. Счёт считается по дню, когда его попросили, оплата с возвратом не считается."


def entry_button(period: str) -> BtnSpec:
    return cb("🧾 Счета и игроки", adm(SECTION, "list", 0, 1, known_period(period)))


def place_name(place: Place) -> str:
    if place.name is None:
        return "экран неизвестен"
    if place.kind is None:
        return GAME_PLACES.get(place.name, place.name)
    chat = "сайт" if place.name == SITE else "бот"
    return f"{chat}, {KINDS.get(place.kind, place.kind)}"


def _bills(found: AskedReport) -> str:
    if not found.asked:
        return "Счетов за этот период не просили."
    share = percent(found.paid / found.asked)
    lines = [f"Попросили счетов: {found.asked}, оплатили {found.paid} ({share})"]
    for place in found.places:
        paid = f"оплатили {place.paid} ({percent(place.paid / place.asked)})"
        got = f", {money(place.money)}" if place.paid else ""
        lines.append(f"• {place_name(place)}: {place.asked}, {paid}{got}")
    return "\n".join(lines)


def _reminders(found: AskedReport) -> str:
    if not found.reminded:
        return "Напоминания: за этот период нет таких, после которых прошли сутки."
    share = percent(found.played / found.reminded)
    return (
        f"Напоминания о бесплатной попытке: {found.reminded}, "
        f"после {found.played} из них игрок сыграл в те же сутки ({share})"
    )


def _reached(found: AskedReport, tz: ZoneInfo) -> str:
    """The reminders, the blocks and the returns, with the day they are known since."""
    if found.since is None:
        return "Напоминания и блокировки бот начал записывать, но записей пока нет."
    since = local_day(found.since, tz).strftime("%d.%m.%Y")
    return (
        f"{_reminders(found)}\n"
        f"Заблокировали бота: {found.blocked}, вернулись: {found.back}\n"
        f"Эти записи есть с {since}."
    )


def report_text(found: AskedReport, period: str, tz: ZoneInfo) -> str:
    refused = listed(found.refusals, REFUSALS) or ["• отказов не было"]
    blocks = [
        f"🧾 Счета и игроки 📅 {PERIODS[period]}",
        _bills(found),
        "\n".join(["Не дали вывести звёзды", *refused]),
        _reached(found, tz),
        SCOPE,
    ]
    return "\n\n".join(blocks)


@section(SECTION)
async def asked_section(ctx: Ctx, data: AdmCb) -> Rendered:
    period, now = known_period(data.value), datetime.now(UTC)
    span = (await counted_frame(ctx, period, now)).span
    utc = now.replace(tzinfo=None)
    found = await report(ctx.uow, span, days_of(span, utc, ctx.config.tz), utc)
    periods = [
        cb(f"✅ {PERIODS[key]}" if key == period else PERIODS[key], adm(SECTION, value=key))
        for key in REPORT_PERIODS
    ]
    links = [cb("📈 Воронка", drill("st_fun", period))]
    if admins.is_main(ctx.config, ctx.user_id):
        links.append(cb("📒 Журнал", journal_cb()))
    back = [cb("⬅️ Назад", drill("st_game", period))]
    rows: Rows = [periods[:2], periods[2:], links, back]
    return panel(report_text(found, period, ctx.config.tz), rows)
