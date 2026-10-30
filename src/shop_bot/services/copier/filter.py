from __future__ import annotations

import calendar
import re
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta, timezone
from typing import Any

MONTHS_MAP: dict[str, int] = {
    # Russian
    "январь": 1,
    "января": 1,
    "янв": 1,
    "январе": 1,
    "февраль": 2,
    "февраля": 2,
    "фев": 2,
    "феврале": 2,
    "март": 3,
    "марта": 3,
    "мар": 3,
    "марте": 3,
    "апрель": 4,
    "апреля": 4,
    "апр": 4,
    "апреле": 4,
    "май": 5,
    "мая": 5,
    "мае": 5,
    "июнь": 6,
    "июня": 6,
    "июн": 6,
    "июне": 6,
    "июль": 7,
    "июля": 7,
    "июл": 7,
    "июле": 7,
    "август": 8,
    "августа": 8,
    "авг": 8,
    "августе": 8,
    "сентябрь": 9,
    "сентября": 9,
    "сен": 9,
    "сент": 9,
    "сентябре": 9,
    "октябрь": 10,
    "октября": 10,
    "окт": 10,
    "октябре": 10,
    "ноябрь": 11,
    "ноября": 11,
    "ноя": 11,
    "нояб": 11,
    "ноябре": 11,
    "декабрь": 12,
    "декабря": 12,
    "дек": 12,
    "декабре": 12,
    # English
    "january": 1,
    "jan": 1,
    "february": 2,
    "feb": 2,
    "march": 3,
    "mar": 3,
    "april": 4,
    "apr": 4,
    "may": 5,
    "june": 6,
    "jun": 6,
    "july": 7,
    "jul": 7,
    "august": 8,
    "aug": 8,
    "september": 9,
    "sept": 9,
    "sep": 9,
    "october": 10,
    "oct": 10,
    "november": 11,
    "nov": 11,
    "december": 12,
    "dec": 12,
}

RANGE_SPLIT_RE = re.compile(
    r"\s+(?:по|до|-|—|–)\s+|\s*(?:—|–|\.{2}|по|до)\s*|(?<=\d)-(?=\d{1,2}\.)"
)


MSK = timezone(timedelta(hours=3), "Europe/Moscow")


def _normalize_dt(dt: datetime, naive_tz: timezone = UTC) -> datetime:
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=naive_tz)
    return dt.astimezone(UTC).replace(tzinfo=None)


def format_post_ids(post_ids: set[int] | list[int]) -> str:
    if not post_ids:
        return ""
    sorted_ids = sorted(post_ids)
    ranges: list[str] = []
    start = end = sorted_ids[0]
    for n in sorted_ids[1:]:
        if n == end + 1:
            end = n
        else:
            ranges.append(f"{start}-{end}" if start != end else f"{start}")
            start = end = n
    ranges.append(f"{start}-{end}" if start != end else f"{start}")
    if len(ranges) > 20:
        return ", ".join(ranges[:20]) + f" ... (всего {len(sorted_ids)} постов)"
    return ", ".join(ranges)


def merge_date_ranges(ranges: list[tuple[datetime, datetime]]) -> list[tuple[datetime, datetime]]:
    if not ranges:
        return []
    sorted_ranges = sorted(ranges, key=lambda r: (r[0], r[1]))
    merged: list[tuple[datetime, datetime]] = [sorted_ranges[0]]
    for cur_start, cur_end in sorted_ranges[1:]:
        prev_start, prev_end = merged[-1]
        if cur_start <= prev_end or (cur_start - prev_end).total_seconds() <= 1:
            merged[-1] = (prev_start, max(prev_end, cur_end))
        else:
            merged.append((cur_start, cur_end))
    return merged


@dataclass
class DeletionFilter:
    date_ranges: list[tuple[datetime, datetime]] = field(default_factory=list)
    post_ids: set[int] = field(default_factory=set)

    def should_delete(self, message_date: datetime, message_id: int) -> bool:
        if message_id in self.post_ids:
            return True
        if not self.date_ranges:
            return False
        msg_dt = _normalize_dt(message_date)
        return any(
            _normalize_dt(start, MSK) <= msg_dt <= _normalize_dt(end, MSK)
            for start, end in self.date_ranges
        )

    def format_summary(self) -> str:
        if not self.date_ranges and not self.post_ids:
            return "⚠️ Фильтр пуст — посты не будут удалены."

        lines = ["🎯 <b>План выборочного удаления:</b>"]
        if self.date_ranges:
            lines.append("\n📅 <b>Периоды и даты:</b>")
            for start, end in self.date_ranges:
                if start.date() == end.date():
                    lines.append(f"• <code>{start.strftime('%d.%m.%Y')}</code>")
                else:
                    lines.append(
                        f"• <code>{start.strftime('%d.%m.%Y')} — {end.strftime('%d.%m.%Y')}</code>"
                    )
        if self.post_ids:
            lines.append("\n🆔 <b>Номера постов:</b>")
            lines.append(f"• <code>{format_post_ids(self.post_ids)}</code>")

        lines.append(
            f"\n📊 <i>Итого: {len(self.date_ranges)} период(ов) дат, {len(self.post_ids)} отдельных постов.</i>"
        )
        return "\n".join(lines)

    def to_dict(self) -> dict[str, Any]:
        return {
            "date_ranges": [[s.isoformat(), e.isoformat()] for s, e in self.date_ranges],
            "post_ids": sorted(self.post_ids),
        }

    @classmethod
    def from_dict(cls, data: dict[str, Any]) -> DeletionFilter:
        date_ranges = [
            (datetime.fromisoformat(item[0]), datetime.fromisoformat(item[1]))
            for item in data.get("date_ranges", [])
        ]
        post_ids = set(data.get("post_ids", []))
        return cls(date_ranges=date_ranges, post_ids=post_ids)


def _parse_raw_date(s: str, default_year: int) -> datetime:
    clean = s.strip()
    m = re.match(r"^(\d{1,2})\.(\d{1,2})\.(\d{4})$", clean)
    if m:
        return datetime(int(m.group(3)), int(m.group(2)), int(m.group(1)))
    m = re.match(r"^(\d{4})-(\d{1,2})-(\d{1,2})$", clean)
    if m:
        return datetime(int(m.group(1)), int(m.group(2)), int(m.group(3)))
    m = re.match(r"^(\d{1,2})\.(\d{1,2})$", clean)
    if m:
        return datetime(default_year, int(m.group(2)), int(m.group(1)))
    raise ValueError(f"Неверный формат даты: '{clean}'")


def _parse_month(token: str, default_year: int) -> tuple[datetime, datetime] | None:
    cleaned = re.sub(r"^(?:в|за|на|месяц|delete|remove)\s+", "", token.strip(), flags=re.I)
    m = re.match(r"^([a-zа-яё]+)(?:\s+(\d{4}))?$", cleaned, flags=re.I)
    if not m:
        return None
    word = m.group(1).lower()
    month = MONTHS_MAP.get(word)
    if not month:
        return None
    year = int(m.group(2)) if m.group(2) else default_year
    start = datetime(year, month, 1, 0, 0, 0, 0)
    last_day = calendar.monthrange(year, month)[1]
    end = datetime(year, month, last_day, 23, 59, 59, 999999)
    return (start, end)


def _parse_date_range(token: str, default_year: int) -> tuple[datetime, datetime] | None:
    cleaned = re.sub(r"^(?:период|диапазон|с|c)\s+", "", token.strip(), flags=re.I)
    parts = RANGE_SPLIT_RE.split(cleaned, maxsplit=1)
    if len(parts) != 2:
        return None
    try:
        start_d = _parse_raw_date(parts[0], default_year)
        end_d = _parse_raw_date(parts[1], default_year)
    except ValueError:
        return None
    start = start_d.replace(hour=0, minute=0, second=0, microsecond=0)
    end = end_d.replace(hour=23, minute=59, second=59, microsecond=999999)
    if start > end:
        start, end = (
            end.replace(hour=0, minute=0, second=0, microsecond=0),
            start.replace(hour=23, minute=59, second=59, microsecond=999999),
        )
    return (start, end)


def _parse_single_date(token: str, default_year: int) -> tuple[datetime, datetime] | None:
    cleaned = re.sub(r"^(?:посты?\s+(?:за|от|на)|за|дата|день)\s+", "", token.strip(), flags=re.I)
    try:
        d = _parse_raw_date(cleaned, default_year)
    except ValueError:
        return None
    start = d.replace(hour=0, minute=0, second=0, microsecond=0)
    end = d.replace(hour=23, minute=59, second=59, microsecond=999999)
    return (start, end)


def _parse_posts(token: str) -> set[int] | None:
    has_keyword = bool(
        re.search(
            r"\b(пост[ыаов]?|post[s]?|id[s]?|ид|номера?|номер|постов)\b|№|#|t\.me/",
            token,
            flags=re.I,
        )
    )
    is_numbers = bool(re.match(r"^[\d\s,–—\-#№:]+$", token.strip())) and not re.search(
        r"\d{1,2}\.\d{1,2}", token
    )
    if not (has_keyword or is_numbers):
        return None

    ids: set[int] = set()
    for m in re.finditer(r"t\.me/(?:[a-zA-Z0-9_]+/)+(\d+)", token):
        ids.add(int(m.group(1)))
    cleaned = re.sub(r"t\.me/(?:[a-zA-Z0-9_]+/)+(\d+)", " ", token)

    for m in re.finditer(r"(\d+)\s*[-—–]\s*(\d+)", cleaned):
        a, b = int(m.group(1)), int(m.group(2))
        if abs(a - b) > 50000:
            raise ValueError(f"Слишком большой диапазон постов: {a}-{b}")
        for i in range(min(a, b), max(a, b) + 1):
            ids.add(i)
    cleaned = re.sub(r"(\d+)\s*[-—–]\s*(\d+)", " ", cleaned)

    for m in re.finditer(r"\b(\d+)\b", cleaned):
        ids.add(int(m.group(1)))

    if not ids and has_keyword:
        raise ValueError(f"Не удалось извлечь номера постов из: '{token}'")
    return ids if ids else None


def _parse_rule_token(
    token: str, default_year: int, date_ranges: list[tuple[datetime, datetime]], post_ids: set[int]
) -> bool:
    clean = token.strip()
    if not clean:
        return True
    if single := _parse_single_date(clean, default_year):
        date_ranges.append(single)
        return True
    if rng := _parse_date_range(clean, default_year):
        date_ranges.append(rng)
        return True
    if month_rng := _parse_month(clean, default_year):
        date_ranges.append(month_rng)
        return True
    if posts := _parse_posts(clean):
        post_ids.update(posts)
        return True
    return False


def parse_deletion_rules(text: str) -> DeletionFilter:
    if not text or not text.strip():
        raise ValueError("Пустые правила удаления. Укажите даты, месяцы или номера постов.")

    default_year = datetime.now().year
    raw_lines = [line.strip() for line in text.strip().splitlines() if line.strip()]
    date_ranges: list[tuple[datetime, datetime]] = []
    post_ids: set[int] = set()

    for line in raw_lines:
        line_clean = re.sub(r"^[•\-*]\s*|^\d+\.\s+|^\d+\)\s*", "", line).strip()
        if not line_clean:
            continue
        sub_tokens = [p.strip() for p in re.split(r",(?!\s*\d+\b)", line_clean) if p.strip()]
        for sub in sub_tokens:
            if not _parse_rule_token(sub, default_year, date_ranges, post_ids):
                raise ValueError(f"Не удалось распознать правило: '{sub}'")

    if not date_ranges and not post_ids:
        raise ValueError("Не удалось распознать ни одного правила для удаления.")

    return DeletionFilter(date_ranges=merge_date_ranges(date_ranges), post_ids=post_ids)
