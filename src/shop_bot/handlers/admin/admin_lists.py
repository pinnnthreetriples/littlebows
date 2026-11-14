"""The look every admin list shares: how a person, a moment and a reason are written, the page
of a list, the period row and the buttons that open an order. Lists are plain text, numbered;
the numbers under the text are the buttons."""

from collections.abc import Callable
from dataclasses import dataclass
from datetime import datetime
from zoneinfo import ZoneInfo

from aiogram import Bot
from aiogram.types import MessageEntity

from shop_bot.handlers.admin.common import adm, panel
from shop_bot.handlers.admin.game_ask import plural
from shop_bot.handlers.admin.stats import PERIODS
from shop_bot.keyboards.builder import cb, nav_row
from shop_bot.repos.list_rows import OrderRow, PayInfo, Who
from shop_bot.services.commands import bot_username
from shop_bot.services.entities import join_lines, utf16_len
from shop_bot.services.pagination import page_count
from shop_bot.services.pricing import usd
from shop_bot.services.promo import localize
from shop_bot.services.render import BtnSpec, Rendered, Rows
from shop_bot.services.video_peek import payload_of

PER_PAGE = 8
EMPTY = "👤 Пока никого за этот период"
EMPTY_QUEUE = "👤 Пока никого"
VIDEOS_SHOWN = 5
# The screens an order can be opened from and the action that shows them again: its «Назад» goes
# back to the same screen (the statistics open an order from «Подробно», the queue from its list).
PARENTS = {"st_vid": "detail", "delivery_list": "list"}
METHODS = {"stars": "Stars", "cryptobot": "CryptoBot", "promo": "промокод"}
# The sign of why an order was made; a manual order and an unknown reason have their own.
SOURCE_ICONS = {"video": "💵", "game": "🎮", "gift": "🎁", "shop": "🧾"}
UNKNOWN_ICON = "❔"
GONE = "🗑 удалено"


def name_of(who: Who) -> str:
    """«@ник (id)», else «Имя (id)», else «— (id)»."""
    label = f"@{who.username}" if who.username else (who.first_name or "—")
    return f"{label} ({who.user_id})"


def person(who: Who) -> str:
    """«@ник», else the profile name, else «—»; never the id. The screens are plain text with
    entities, so a name needs no escaping; its spaces and line breaks are folded into one line."""
    label = f"@{who.username}" if who.username else " ".join((who.first_name or "").split())
    return label or "—"


def stamp(at: datetime, tz: ZoneInfo) -> str:
    """A UTC moment of the database as shop time: «10.11 14:32»."""
    return f"{localize(at, tz):%d.%m %H:%M}"


def when(at: datetime, tz: ZoneInfo) -> str:
    """«🕐 10.11 14:32»."""
    return f"🕐 {stamp(at, tz)}"


def source_icon(source: str | None) -> str:
    return SOURCE_ICONS.get(source or "", UNKNOWN_ICON)


def prize_text(videos: int, tries: int, title: str | None) -> str:
    """«2 видео», «🎟 попытка», «пусто»; the prize's own title when it is still known."""
    if videos:
        prize = f"{videos} видео"
    elif tries:
        prize = (
            "🎟 попытка"
            if tries == 1
            else f"🎟 {tries} {plural(tries, 'попытка', 'попытки', 'попыток')}"
        )
    else:
        prize = "пусто"
    return f"{prize} («{title}»)" if title else prize


def prize_icons(videos: int, tries: int) -> str:
    """The prize of a play in signs: «🎬 2», «🍀 1», «❌» for an empty one."""
    parts = [f"🎬 {videos}"] * bool(videos) + [f"🍀 {tries}"] * bool(tries)
    return " ".join(parts) or "❌"


def pay_text(pay: PayInfo) -> str:
    """What was paid, with spaces only: «⭐ 80 Stars», «$2.50 CryptoBot 🏷 SALE»,
    «бесплатно промокод», «⭐ 80 Stars ↩️ возвращено»."""
    if pay.method == "stars":
        amount = f"⭐ {pay.stars}"
    elif pay.method == "cryptobot":
        amount = usd(pay.cents)
    else:
        amount = "бесплатно"
    parts = [amount, METHODS.get(pay.method, pay.method)]
    if pay.promo_code:
        parts.append(f"🏷 {pay.promo_code}")
    if pay.refunded:
        parts.append("↩️ возвращено")
    return " ".join(parts)


def video_refs(link_ids: tuple[int, ...], base: str) -> tuple[str, list[MessageEntity]]:
    """«🎬 №62 №379 …ещё 13»: every shown number is a link (`base` + the video's payload) that
    brings the video to the admin; a video that left the archive is «🗑 удалено», no link."""
    text, entities = "🎬", []
    for link in link_ids[:VIDEOS_SHOWN]:
        if not link:
            text += f" {GONE}"
            continue
        label = f"№{link}"
        entity = MessageEntity(
            type="text_link",
            offset=utf16_len(text) + 1,
            length=utf16_len(label),
            url=f"{base}{payload_of(link)}",
        )
        entities.append(entity)
        text += f" {label}"
    rest = len(link_ids) - VIDEOS_SHOWN
    return text + (f" …ещё {rest}" if rest > 0 else ""), entities


@dataclass(frozen=True)
class Slice:
    page: int
    pages: int
    offset: int


def slice_of(total: int, page: int) -> Slice:
    """The page to show, held inside the list: a stale button never opens an empty page."""
    pages = page_count(total, PER_PAGE)
    page = min(max(page, 1), pages)
    return Slice(page, pages, (page - 1) * PER_PAGE)


def pager(make: Callable[[int], str], where: Slice) -> Rows:
    """«◀️ n / N ▶️», only when there is more than one page."""
    if where.pages <= 1:
        return []
    prev_page, next_page = max(1, where.page - 1), min(where.pages, where.page + 1)
    return [nav_row(where.page, where.pages, make(prev_page), make(next_page))]


def period_row(make: Callable[[str], str], period: str) -> list[BtnSpec]:
    return [
        cb(f"✅ {label}" if key == period else label, make(key)) for key, label in PERIODS.items()
    ]


def choice_row(make: Callable[[str], str], options: dict[str, str], current: str) -> list[BtnSpec]:
    """A row of filter buttons; the current one is ticked."""
    return [
        cb(f"✅ {label}" if key == current else label, make(key)) for key, label in options.items()
    ]


def parse(value: str, *defaults: str) -> list[str]:
    """The parts of a button's value («d7.a.2»), the missing ones taken from `defaults`."""
    parts = value.split(".")
    return [parts[n] if n < len(parts) and parts[n] else d for n, d in enumerate(defaults)]


def period_in(code: str) -> str:
    return code if code in PERIODS else "today"


@dataclass(frozen=True)
class Nav:
    """Where a list stands: its page, its period and how its buttons call it again."""

    where: Slice
    period: str
    page_cb: Callable[[int], str]
    period_cb: Callable[[str], str]


def stats_list(head: str, body: str, nav: Nav, note: str = "") -> Rendered:
    """A list of the statistics: head, numbered lines, a note; the buttons are the pager, the
    period row (one row of four, no choice screen) and «⬅️ Назад» to the statistics."""
    rows = [
        *pager(nav.page_cb, nav.where),
        period_row(nav.period_cb, nav.period),
        [cb("⬅️ Назад", adm("stats", value=nav.period))],
    ]
    return panel("\n\n".join(part for part in (head, body, note) if part), rows)


def numbered(lines: list[str], offset: int) -> str:
    return "\n".join(f"{offset + n}. {line}" for n, line in enumerate(lines, start=1)) or EMPTY


Linked = tuple[str, list[MessageEntity]]  # a text and the links in it


def numbered_links(lines: list[Linked], offset: int, empty: str = EMPTY) -> Linked:
    """Like `numbered`, for lines that carry entities: the offsets follow the numbers."""
    prefixed: list[Linked] = []
    for n, (line, entities) in enumerate(lines, start=1):
        prefix = f"{offset + n}. "
        shift = utf16_len(prefix)
        moved = [e.model_copy(update={"offset": e.offset + shift}) for e in entities]
        prefixed.append((prefix + line, moved))
    return join_lines(prefixed) if prefixed else (empty, [])


def screen_text(head: str, body: Linked, note: str = "") -> Linked:
    """A screen of a head, a body with links and a note: the links keep their places."""
    prefix = f"{head}\n\n"
    shift = utf16_len(prefix)
    entities = [e.model_copy(update={"offset": e.offset + shift}) for e in body[1]]
    return prefix + body[0] + (f"\n\n{note}" if note else ""), entities


def video_line(row: OrderRow, tz: ZoneInfo, base: str) -> Linked:
    """«💵 🎬 №589 👤 @ник 🕐 14.11 12:44», with the links of the numbers."""
    refs, entities = video_refs(row.link_ids, base)
    sign = f"{source_icon(row.source)} "
    shift = utf16_len(sign)
    moved = [e.model_copy(update={"offset": e.offset + shift}) for e in entities]
    return f"{sign}{refs} 👤 {person(row.who)} {when(row.at, tz)}", moved


async def links_base(bot: Bot) -> str:
    """The start of a link that brings a video to the admin."""
    return f"https://t.me/{await bot_username(bot)}?start="


def linked_panel(text: Linked, rows: Rows) -> Rendered:
    """A screen whose text carries links: no preview card under the list."""
    screen = panel(text[0], rows)
    screen.entities = text[1]
    screen.no_preview = True  # the numbers are links to the bot
    return screen


def pick_screen(
    head: str, options: dict[str, str], current: str, make: Callable[[str], str], back_cb: str
) -> Rendered:
    """The choice a filter button opens: one button per option, the current one ticked."""
    pick = choice_row(make, options, current)
    rows: Rows = [*([button] for button in pick), [cb("⬅️ Назад", back_cb)]]
    return panel(head, rows)


def pairs(buttons: list[BtnSpec]) -> Rows:
    """The filter buttons, two to a row."""
    return [buttons[n : n + 2] for n in range(0, len(buttons), 2)]


def order_cb(order_id: int, page: int, section: str, value: str) -> str:
    return adm("order", "card", order_id, page, f"{section}|{value}")


def parent_cb(token: str, page: int) -> str:
    """The list an order was opened from: the screen, its filters and its page."""
    section, _, value = token.partition("|")
    if section not in PARENTS:
        return adm("stats")
    return adm(section, PARENTS[section], 0, page, value)


def order_buttons(rows: list[OrderRow], where: Slice, section: str, value: str) -> Rows:
    """One numbered button per line that has an order to open, up to eight in a row."""
    buttons = [
        cb(str(where.offset + n), order_cb(row.order_id, where.page, section, value))
        for n, row in enumerate(rows, start=1)
        if row.order_id is not None
    ]
    return [buttons] if buttons else []
