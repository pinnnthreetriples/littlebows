"""When a repeating broadcast goes out: the maths of its two schedule modes.

All stored moments are naive UTC, like everywhere else; «daily» times are read in the shop's time
zone (`config.tz`). Nothing here touches the database."""

import re
from datetime import UTC, date, datetime, time, timedelta
from zoneinfo import ZoneInfo

from shop_bot.db.models.repeat import RepeatBroadcast
from shop_bot.services.errors import Notice
from shop_bot.services.i18n import BASE
from shop_bot.services.notices.rules import local

SPAM_MINUTES = 10  # a shorter interval gets a warning
CLOCK = re.compile(r"(\d{1,2})(?:[:.](\d{2}))?")
DATE = re.compile(r"(\d{1,2})\.(\d{1,2})(?:\.(\d{4}|\d{2}))?")


def parse_time(raw: str) -> str:
    """«9:30», «09.30», «12» → «09:30», «09:30», «12:00»."""
    found = CLOCK.fullmatch(raw.strip())
    hours, minutes = (int(found.group(1)), int(found.group(2) or 0)) if found else (99, 99)
    if hours > 23 or minutes > 59:
        raise Notice("Напишите время так: 12:00 или 9:30 — часы от 0 до 23, минуты от 00 до 59.")
    return f"{hours:02d}:{minutes:02d}"


def parse_until(raw: str, today: date) -> date | None:
    """«31.12.2026», «31.12» (this year, or the next when it has passed); «-» — no end."""
    if raw.strip() in {"-", "—", "нет"}:
        return None
    found = DATE.fullmatch(raw.strip())
    if found is None:
        raise Notice(
            "Напишите дату так: 31.12.2026. «-» — без даты, рассылка идёт, пока её не выключат."
        )
    day, month, year = int(found.group(1)), int(found.group(2)), found.group(3)
    try:
        if year:
            result = date(int(year) + (2000 if len(year) == 2 else 0), month, day)
        else:
            result = date(today.year, month, day)
            if result < today:
                result = date(today.year + 1, month, day)
    except ValueError as error:
        raise Notice("Такой даты нет в календаре. Пример: 31.12.2026.") from error
    if result < today:
        raise Notice("Эта дата уже прошла. Напишите дату не раньше сегодняшней.")
    return result


def clock(hhmm: str) -> time:
    hours, minutes = hhmm.split(":")
    return time(int(hours), int(minutes))


def to_utc(moment: datetime, tz: ZoneInfo) -> datetime:
    """A naive moment on the shop's wall clock → naive UTC."""
    return moment.replace(tzinfo=tz).astimezone(UTC).replace(tzinfo=None)


def next_daily(after: datetime, weekdays: list[int], hhmm: str, tz: ZoneInfo) -> datetime:
    """The first `hhmm` of one of `weekdays` (0 = Monday) strictly after `after`."""
    if not weekdays:
        raise Notice("Выберите хотя бы один день недели.")
    first = local(after, tz).date()
    for shift in range(8):
        day = first + timedelta(days=shift)
        if day.weekday() in weekdays:
            moment = to_utc(datetime.combine(day, clock(hhmm)), tz)
            if moment > after:
                return moment
    raise Notice("Выберите хотя бы один день недели.")


def next_interval(anchor: datetime, minutes: int, after: datetime) -> datetime:
    """The first `anchor + k × interval` after `after`: the cadence stays on the moment of
    switching on, and a stretch of downtime is skipped, not made up."""
    if anchor > after:
        return anchor
    step = timedelta(minutes=minutes)
    return anchor + ((after - anchor) // step + 1) * step


def time_for(broadcast: RepeatBroadcast, lang: str) -> str:
    return broadcast.lang_times.get(lang) or broadcast.at_time


def group_of(broadcast: RepeatBroadcast, lang: str | None) -> str:
    """The slot a person belongs to: their language when it has a time of its own, else «»."""
    if broadcast.mode != "daily":
        return ""
    code = lang or BASE
    return code if code in broadcast.lang_times else ""


def wanted_langs(broadcast: RepeatBroadcast) -> list[str]:
    """The slots a broadcast needs: «» for everyone and one per language with its own time."""
    return ["", *sorted(broadcast.lang_times)] if broadcast.mode == "daily" else [""]


def first_run(
    broadcast: RepeatBroadcast, lang: str, now: datetime, tz: ZoneInfo, immediate: bool
) -> datetime:
    """The next send of a slot that is switched on or re-planned now. An interval broadcast sends
    at once when switched on (`immediate`) and a full interval from now when only edited."""
    if broadcast.mode == "interval":
        return now if immediate else now + timedelta(minutes=broadcast.interval_minutes)
    return next_daily(now, broadcast.weekdays, time_for(broadcast, lang), tz)


def following(
    broadcast: RepeatBroadcast, lang: str, scheduled: datetime, now: datetime, tz: ZoneInfo
) -> datetime:
    """The send after the one that was due at `scheduled`: always later than `now`."""
    if broadcast.mode == "interval":
        return next_interval(scheduled, broadcast.interval_minutes, now)
    return next_daily(now, broadcast.weekdays, time_for(broadcast, lang), tz)


def finished(broadcast: RepeatBroadcast, now: datetime, tz: ZoneInfo) -> bool:
    """The last day of the broadcast is over (the day itself still counts)."""
    return broadcast.until_date is not None and local(now, tz).date() > broadcast.until_date


def spammy(broadcast: RepeatBroadcast) -> bool:
    return broadcast.mode == "interval" and broadcast.interval_minutes < SPAM_MINUTES
