"""Shared bits of the «🎮 Игры» admin screens: parsing typed values and asking for them."""

import re
from decimal import Decimal

from shop_bot.db.models.games import GamePrize
from shop_bot.handlers.admin.common import AdminInput, adm, panel
from shop_bot.handlers.context import Ctx
from shop_bot.keyboards.builder import cb
from shop_bot.repos.uow import Uow
from shop_bot.services.errors import Notice
from shop_bot.services.games.editor import (
    CAP_MAX,
    PAID_WEIGHT_MAX,
    PAID_WEIGHT_MIN,
    WEIGHT_MAX,
    WEIGHT_MIN,
)
from shop_bot.services.games.pool import drawable_prizes
from shop_bot.services.games.prize_rules import DISCOUNT_MAX, DISCOUNT_MIN, DISCOUNT_RANGE
from shop_bot.services.render import Rendered

TITLE_MAX = 32
PRIZE_TITLE_MAX = 64
STARS_MAX = 100_000
VIDEOS_MAX = 1000
PRICE_MAX_DOLLARS = 100_000
PRICE_RE = re.compile(r"\d{1,6}(\.\d{1,2})?")


def parse_title(raw: str) -> str:
    title = raw.strip()
    if not 1 <= len(title) <= TITLE_MAX:
        raise Notice(f"Название — от 1 до {TITLE_MAX} символов.")
    return title


def parse_prize_title(raw: str) -> str | None:
    """The prize's own name; «-» takes it back (the name is «Пусто» / «N видео» again)."""
    title = raw.strip()
    if title == "-":
        return None
    if not 1 <= len(title) <= PRIZE_TITLE_MAX:
        raise Notice(f"Название — от 1 до {PRIZE_TITLE_MAX} символов, или «-», чтобы убрать его.")
    return title


def parse_stars(raw: str) -> int:
    text = raw.strip().lstrip("⭐").strip()
    if not text.isdigit() or not 1 <= int(text) <= STARS_MAX:
        raise Notice(f"Цена в Stars — целое число от 1 до {STARS_MAX}.")
    return int(text)


def parse_price(raw: str) -> int:
    """«3», «3.5», «$3» or «3,50» dollars -> cents; at least one cent."""
    text = raw.strip().lstrip("$").strip().replace(",", ".")
    if not PRICE_RE.fullmatch(text) or Decimal(text) > PRICE_MAX_DOLLARS:
        raise Notice("Нужна сумма в долларах, например 3, 3.5 или 3,50.")
    cents = int(Decimal(text) * 100)
    if cents < 1:
        raise Notice("Цена — не меньше 1 цента.")
    return cents


def parse_weight(raw: str) -> int:
    text = raw.strip()
    if not text.isdigit() or not WEIGHT_MIN <= int(text) <= WEIGHT_MAX:
        raise Notice(f"Вес — целое число от {WEIGHT_MIN} до {WEIGHT_MAX}.")
    return int(text)


def parse_paid_weight(raw: str) -> int:
    """The weight for bought tries: 0 is allowed (never with a bought try)."""
    text = raw.strip()
    if not text.isdigit() or not PAID_WEIGHT_MIN <= int(text) <= PAID_WEIGHT_MAX:
        raise Notice(f"Вес — целое число от {PAID_WEIGHT_MIN} до {PAID_WEIGHT_MAX}.")
    return int(text)


def parse_cap(raw: str) -> int:
    """A hidden limit; 0 is no limit."""
    text = raw.strip()
    if not text.isdigit() or int(text) > CAP_MAX:
        raise Notice(f"Нужно целое число от 0 до {CAP_MAX}; 0 — без лимита.")
    return int(text)


def parse_videos(raw: str, minimum: int = 0) -> int:
    """A number of videos; a prize may be 0 (empty)."""
    text = raw.strip()
    if not text.isdigit() or not minimum <= int(text) <= VIDEOS_MAX:
        raise Notice(f"Нужно целое число видео от {minimum} до {VIDEOS_MAX}.")
    return int(text)


TRY_WORDS = ("попытка", "п", "try", "🎟")
# «скидка 25», «скидка 25%», «25%», «купон 25»
DISCOUNT_RE = re.compile(r"(?:(?:скидка|купон)\s*)?(\d{1,3})\s*%|(?:скидка|купон)\s*(\d{1,3})")
COUPON_WORD = "купон"
PRIZE_HOW = (
    "Пришлите число видео (0 — пустой приз), «попытка» — приз 🎟 одна дополнительная попытка, "
    f"«скидка 25» — три сундука с видео со скидкой в процентах (от {DISCOUNT_MIN} до "
    f"{DISCOUNT_MAX}) прямо в игре, только пока они открыты, или «купон 25» — скидка на одну "
    "покупку обычных видео, действует 24 часа."
)


def parse_prize(raw: str) -> tuple[int, int, int]:
    """What a prize gives, as (videos, tries, discount percent): a number of videos (0: empty),
    «попытка» or «скидка 25»."""
    text = raw.strip().lower()
    if text in TRY_WORDS:
        return 0, 1, 0
    found = DISCOUNT_RE.fullmatch(text)
    if found is None:
        return parse_videos(raw), 0, 0
    percent = int(found[1] or found[2])
    if not DISCOUNT_MIN <= percent <= DISCOUNT_MAX:
        raise Notice(DISCOUNT_RANGE)
    return 0, 0, percent


def coupon_asked(raw: str) -> bool:
    """«купон 25»: the discount comes as the 24-hour coupon, not as the chests."""
    return raw.strip().lower().startswith(COUPON_WORD)


def plural(n: int, one: str, few: str, many: str) -> str:
    if n % 10 == 1 and n % 100 != 11:
        return one
    if 2 <= n % 10 <= 4 and not 12 <= n % 100 <= 14:
        return few
    return many


def prizes_word(n: int) -> str:
    return f"{n} {plural(n, 'приз', 'приза', 'призов')}"


def videos_word(n: int, tries: int = 0, discount: int = 0, coupon: bool = False) -> str:
    """The prize as the admin reads it: «3 видео», «🎟 попытка», «🎟 попыток: 3», «скидка 25%»,
    «купон 25%» or «пусто»."""
    if n > 0:
        return f"{n} видео"
    if discount > 0:
        return f"{COUPON_WORD if coupon else 'скидка'} {discount}%"
    if tries > 1:
        return f"🎟 попыток: {tries}"
    return "🎟 попытка" if tries > 0 else "пусто"


async def ask(ctx: Ctx, kind: str, text: str, cancel: str, **payload: object) -> Rendered:
    """Waits for the admin's next message as `kind`; Cancel goes back to the `cancel` screen."""
    await ctx.state.set_state(AdminInput.value)
    await ctx.put(admin_input={"kind": kind, "cancel": cancel, **payload})
    return panel(text, [[cb("Отмена", cancel)]])


def game_cb(action: str, game_id: int = 0, page: int = 1, value: str = "") -> str:
    return adm("games", action, game_id, page, value)


def prize_cb(action: str, item_id: int = 0, page: int = 1, value: str = "") -> str:
    return adm("gprize", action, item_id, page, value)


async def chance_base(uow: Uow, prizes: list[GamePrize]) -> tuple[int, set[int]]:
    """(sum of the weights, ids) of the prizes the archive can pay out: the players' wheel shows
    only those, so a chance is a share of that sum."""
    live = await drawable_prizes(uow, prizes)
    return sum(max(p.weight, 0) for p in live), {p.id for p in live}


def prize_line(
    videos: int,
    weight: int,
    total: int,
    title: str | None = None,
    tries: int = 0,
    active: bool = True,
    discount: int = 0,
    coupon: bool = False,
) -> str:
    """A prize as the admin reads it: «1 видео · вес 22 · 22.0%», with its own name first; one
    the archive cannot pay out reads «не выпадает» (the players do not see it)."""
    base = videos_word(videos, tries, discount, coupon)
    if title:
        name = f"{title} ({base})"
    elif tries > 0 and videos <= 0:
        name = "🎟 Попытка" if tries == 1 else f"🎟 Попыток: {tries}"
    else:
        name = base.capitalize()
    if not active:
        return f"{name} · вес {weight} · не выпадает: мало видео"
    return (
        f"{name} · вес {weight} · {max(weight, 0) / total * 100:.1f}%"
        if total
        else f"{name} · вес {weight}"
    )
