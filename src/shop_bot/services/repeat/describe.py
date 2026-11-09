"""A repeating broadcast in plain words: for its admin card, the list and the final check."""

from datetime import datetime
from zoneinfo import ZoneInfo

from shop_bot.db.models.repeat import RepeatBroadcast, RepeatSlot
from shop_bot.services.i18n import LANGS
from shop_bot.services.notices.rules import local, show_delay
from shop_bot.services.repeat.schedule import SPAM_MINUTES, first_run, spammy

DAYS = ("пн", "вт", "ср", "чт", "пт", "сб", "вс")
WEEK = list(range(7))
WARNING = (
    f"⚠️ Чаще раза в {SPAM_MINUTES} минут — это похоже на спам: люди могут заблокировать бота. "
    "Если так и задумано, всё в порядке."
)


def show_days(weekdays: list[int]) -> str:
    days = sorted(set(weekdays))
    if days == WEEK:
        return "каждый день"
    if days == [0, 1, 2, 3, 4]:
        return "по будням"
    if days == [5, 6]:
        return "по выходным"
    return ", ".join(DAYS[d] for d in days) or "ни в один день"


def flag(lang: str) -> str:
    return LANGS[lang].split()[0] if lang in LANGS else lang


def when_short(b: RepeatBroadcast) -> str:
    """«каждые 3 ч» / «каждый день в 12:00»: the schedule in a few words."""
    if b.mode == "interval":
        return f"каждые {show_delay(b.interval_minutes)}"
    return f"{show_days(b.weekdays)} в {b.at_time}"


def own_times(b: RepeatBroadcast) -> str:
    return ", ".join(f"{flag(lang)} в {at}" for lang, at in sorted(b.lang_times.items()))


def summary(b: RepeatBroadcast) -> str:
    """One sentence for the final check: «Каждые 3 ч, всем, первая — сразу.»"""
    if b.mode == "interval":
        text = f"Каждые {show_delay(b.interval_minutes)}, всем, первая — сразу"
    else:
        text = f"{show_days(b.weekdays).capitalize()} в {b.at_time}, всем"
        text += f" (для {own_times(b)})" if b.lang_times else ""
    return text + "."


def sentence(b: RepeatBroadcast, tz: ZoneInfo) -> str:
    """What the broadcast does, for its card."""
    if b.mode == "interval":
        return (
            f"⏱ Каждые {show_delay(b.interval_minutes)}, всем пользователям. Счёт идёт от "
            "включения: первое сообщение уходит сразу."
        )
    text = f"📅 {show_days(b.weekdays).capitalize()} в {b.at_time} по времени магазина ({tz.key})."
    if b.lang_times:
        text += f"\n🌍 Своё время: {own_times(b)}. Остальным — в {b.at_time}."
    return text


def next_time(moment: datetime | None, now: datetime, tz: ZoneInfo) -> str:
    if moment is None:
        return "—"
    when = f"{local(moment, tz):%d.%m %H:%M}"
    if moment <= now:
        return f"{when} (сейчас, в течение минуты)"
    minutes = max(1, int((moment - now).total_seconds() // 60))
    return f"{when} (через {show_delay(minutes)})"


def _moment(slot: RepeatSlot) -> datetime:
    return slot.next_run_at or datetime.max


def first_send(b: RepeatBroadcast, now: datetime, tz: ZoneInfo) -> str:
    """What happens when the broadcast is switched on."""
    if b.mode == "interval":
        return "первое сообщение уйдёт сразу"
    return f"ближайшая отправка {next_time(first_run(b, '', now, tz, True), now, tz)}"


def next_lines(
    b: RepeatBroadcast, slots: list[RepeatSlot], now: datetime, tz: ZoneInfo
) -> list[str]:
    """When the next send is: one line, or one per language that has its own time."""
    if not b.enabled:
        return [f"⏭ Сейчас выключена. После включения: {first_send(b, now, tz)}."]
    planned = sorted((s for s in slots if s.next_run_at is not None), key=_moment)
    if b.until_date is not None:
        planned = [s for s in planned if local(_moment(s), tz).date() <= b.until_date]
    if not planned:
        return ["⏭ Следующая отправка: больше не будет — дата окончания раньше."]
    if len(planned) == 1:
        return [f"⏭ Следующая отправка: {next_time(_moment(planned[0]), now, tz)}"]
    lines = ["⏭ Следующая отправка:"]
    for slot in planned:
        who = flag(slot.lang) if slot.lang else "остальным"
        lines.append(f"  {who} — {next_time(_moment(slot), now, tz)}")
    return lines


def until_line(b: RepeatBroadcast) -> str:
    if b.until_date is None:
        return "📅 Без даты окончания: идёт, пока её не выключат."
    return f"📅 Остановится сама после {b.until_date:%d.%m.%Y}."


def extras(b: RepeatBroadcast) -> list[str]:
    old = "удаляется" if b.delete_previous else "остаётся в чате"
    return [f"🗑 Прошлое сообщение у человека {old}, когда приходит новое.", until_line(b)]


def warning(b: RepeatBroadcast) -> list[str]:
    return [WARNING] if spammy(b) else []


def counters(b: RepeatBroadcast, tz: ZoneInfo) -> str:
    last = f"{local(b.last_sent_at, tz):%d.%m %H:%M}" if b.last_sent_at else "ещё не было"
    return (
        f"📊 Отправок: {b.runs} · доставлено: {b.delivered} · заблокировали бота: {b.blocked} · "
        f"ошибок: {b.failed}\nПоследняя отправка: {last}"
    )
