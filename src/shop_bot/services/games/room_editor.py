"""The owner's editor of the secret room's star wheel (GET and PUT /api/admin/room).

The wheel has SECTORS_MIN..SECTORS_MAX sectors in an order the owner sets (room.py): each one's stars
(0 is «пусто») and weight; the list's length is the number of sectors, so a save adds or removes
them. Next to it: the spin price and the packs of game
stars a player can buy.

The spin price is the setting `game_try_price_stars`: one play costs that many game stars and a
bought try that many Telegram Stars (tries.py), so the main editor's «Цена в ⭐ Stars» is the same
number. A save writes it only when it brings one (the owner changed it here) that differs from the
one stored, so saving the wheel never puts back a price changed meanwhile in the main editor. The
packs are `game_star_packs` (wallet.py), written only when a save brings them. A save checks
everything before it writes anything; the request's unit of work commits it.

The body of `room_wheel_json` (and of the save's answer):

    sectors[]: id (the place on the wheel, 1..N), stars, weight,
               chance (percent, 2 decimals: weight / sum of weights)
    spin_price, packs[] (ascending), withdraw_days, withdraw_min (the stars withdrawal's window and
    its least balance, withdraw.py)
    gift_super_stars, gift_super_videos, gift_full_stars, gift_full_tariff (gifts.py; 0: none)
    gift_tariffs[]: id, name (the tariffs «Полный доступ» with a link, to choose from)
    limits: sectors_min, sectors_max, stars_max, weight_max, price_max, pack_max, packs_max, withdraw_days_max, withdraw_min_max (what a save accepts)"""

from typing import Any

from shop_bot.repos.uow import Uow
from shop_bot.services import admin_journal
from shop_bot.services.errors import Notice
from shop_bot.services.games.economics import check_live_rtp
from shop_bot.services.games.gifts import SETTINGS as GIFTS
from shop_bot.services.games.reels.terms import check_terms, hold
from shop_bot.services.games.room import FREE_CAP, TOP_DEPOSIT, wheel
from shop_bot.services.games.wallet import PACKS_KEY, packs
from shop_bot.services.games.withdraw import DAYS_KEY, DAYS_MAX, MIN_KEY, MIN_MAX, limits
from shop_bot.services.i18n import mark, t

SECTORS_MIN, SECTORS_MAX = 4, 12
STARS_MAX = 100_000  # the stars of one sector
WEIGHT_MAX = 100_000
PRICE_MAX = 100_000  # as the main editor's price of a try (admin_api.STARS)
PACK_MAX = 10_000  # the most Telegram Stars one invoice may ask for
PACKS_MAX = 8
GIFT_VIDEOS_MAX = 500
PRICE_KEY = "game_try_price_stars"

COUNT = mark("У колеса комнаты от {min} до {max} секторов.")
BAD_STARS = mark("Звёзды сектора — целое число от 0 до {max}.")
BAD_WEIGHT = mark("Вес сектора — целое число от 0 до {max}.")
NO_WEIGHT = mark("Сумма весов должна быть больше 0, иначе ничего не выпадет.")
BAD_PRICE = mark("Цена прокрута — целое число звёзд от 1 до {max}.")
BAD_DAYS = mark("Окно вывода — целое число дней от 1 до {max}.")
BAD_MIN = mark("Минимум для вывода — целое число звёзд от 1 до {max}.")
BAD_GATE = mark("Порог пополнений и потолок без пополнения — целые числа звёзд от 0 до {max}.")
BAD_GIFTS = mark("Подарки: цели от 0 до {max} звёзд, видео от 1 до {videos}.")
BAD_PACKS = mark("Пакеты звёзд: от 1 до {count} целых чисел от 1 до {max}, по возрастанию.")


def _whole(value: object, low: int, high: int) -> int | None:
    """The value if it is a whole number in low..high (a JSON true is no number), else None."""
    if isinstance(value, int) and not isinstance(value, bool) and low <= value <= high:
        return value
    return None


def check_sectors(sectors: object) -> list[tuple[int, int]]:
    """The sectors (SECTORS_MIN..SECTORS_MAX of them) as (stars, weight), in order, or a Notice."""
    if not isinstance(sectors, list) or not SECTORS_MIN <= len(sectors) <= SECTORS_MAX:
        raise Notice(t(COUNT, min=SECTORS_MIN, max=SECTORS_MAX))
    found = []
    for n, sector in enumerate(sectors, start=1):
        if not isinstance(sector, dict) or sector.get("id", n) != n:
            raise Notice(t(COUNT, min=SECTORS_MIN, max=SECTORS_MAX))
        stars = _whole(sector.get("stars"), 0, STARS_MAX)
        if stars is None:
            raise Notice(t(BAD_STARS, max=STARS_MAX))
        weight = _whole(sector.get("weight"), 0, WEIGHT_MAX)
        if weight is None:
            raise Notice(t(BAD_WEIGHT, max=WEIGHT_MAX))
        found.append((stars, weight))
    if sum(weight for _, weight in found) <= 0:
        raise Notice(t(NO_WEIGHT))
    return found


def check_price(value: object) -> int:
    price = _whole(value, 1, PRICE_MAX)
    if price is None:
        raise Notice(t(BAD_PRICE, max=PRICE_MAX))
    return price


def check_withdraw(days: object, least: object) -> tuple[int, int]:
    """The withdrawal's window in days and its minimum in stars, or a Notice."""
    window, floor = _whole(days, 1, DAYS_MAX), _whole(least, 1, MIN_MAX)
    if window is None:
        raise Notice(t(BAD_DAYS, max=DAYS_MAX))
    if floor is None:
        raise Notice(t(BAD_MIN, max=MIN_MAX))
    return window, floor


def check_gate(deposit: object, cap: object) -> tuple[int, int]:
    """The stars a player must have bought to win the big sectors, and the biggest sector the
    others win; 0 in either: no limit. Or a Notice."""
    need, most = _whole(deposit, 0, STARS_MAX), _whole(cap, 0, STARS_MAX)
    if need is None or most is None:
        raise Notice(t(BAD_GATE, max=STARS_MAX))
    return need, most


def check_packs(value: object) -> list[int]:
    """A non-empty list of at most PACKS_MAX packs, each 1..PACK_MAX stars, ascending."""
    found = [_whole(p, 1, PACK_MAX) for p in value] if isinstance(value, list) else []
    sized = 1 <= len(found) <= PACKS_MAX
    whole = [p for p in found if p is not None]
    if not sized or len(whole) != len(found) or whole != sorted(set(whole)):
        raise Notice(t(BAD_PACKS, count=PACKS_MAX, max=PACK_MAX))
    return whole


def check_gifts(values: list[object]) -> list[int]:
    """The gifts (gifts.py SETTINGS order): the goal and the videos of «super», the goal and the
    tariff of «full»; 0 in a goal or the tariff: no such gift. Or a Notice."""
    found = [_whole(value, 0, STARS_MAX) for value in values]
    whole = [n for n in found if n is not None]
    if len(whole) != len(found) or not 1 <= whole[1] <= GIFT_VIDEOS_MAX:
        raise Notice(t(BAD_GIFTS, max=STARS_MAX, videos=GIFT_VIDEOS_MAX))
    return whole


async def _gifts(uow: Uow) -> dict[str, Any]:
    """The gifts' settings and the tariffs «full» can give (the ones with a link)."""
    tariffs = [{"id": x.id, "name": x.name} for x in await uow.tariffs.all() if x.url]
    return {key: await uow.settings.get_int(key) for key in GIFTS} | {"gift_tariffs": tariffs}


async def room_wheel_json(uow: Uow) -> dict[str, Any]:
    sectors = await wheel(uow)
    days, least = await limits(uow)
    total = sum(max(weight, 0) for *_, weight in sectors)
    return {
        "sectors": [
            {
                "id": sector_id,
                "stars": stars,
                "weight": weight,
                "chance": round(max(weight, 0) * 100 / total, 2) if total else 0.0,
            }
            for sector_id, stars, weight in sectors
        ],
        "spin_price": await uow.settings.get_int(PRICE_KEY),
        "packs": await packs(uow),
        "withdraw_days": days,
        "withdraw_min": least,
        "top_deposit": await uow.settings.get_int(TOP_DEPOSIT),
        "free_cap": await uow.settings.get_int(FREE_CAP),
        **await _gifts(uow),
        "limits": {
            "sectors_min": SECTORS_MIN,
            "sectors_max": SECTORS_MAX,
            "stars_max": STARS_MAX,
            "weight_max": WEIGHT_MAX,
            "price_max": PRICE_MAX,
            "pack_max": PACK_MAX,
            "packs_max": PACKS_MAX,
            "withdraw_days_max": DAYS_MAX,
            "withdraw_min_max": MIN_MAX,
        },
    }


async def new_prices(uow: Uow, price: int | None, pack_list: list[int] | None) -> bool:
    """Whether a save changes what the players pay. None: not in the save, so it stays; a
    page from before 2026-12-23 sends both back as they were."""
    now = await uow.settings.get_int(PRICE_KEY)
    return price not in (None, now) or pack_list not in (None, await packs(uow))


async def new_terms(uow: Uow, window: tuple[int, int] | None, gifts: list[int] | None) -> bool:
    """Whether a save changes the withdrawal's terms or the gifts. None: not in the save."""
    now = [await uow.settings.get_int(key) for key in GIFTS]
    return window not in (None, await limits(uow)) or gifts not in (None, now)


def _sectors_text(sectors: list[tuple[int, int]]) -> str:
    return ", ".join(f"{stars} ({weight})" for stars, weight in sectors)


async def save_room_wheel(
    uow: Uow,
    sectors: list[tuple[int, int]],
    price: int | None,
    pack_list: list[int] | None,
    window: tuple[int, int] | None = None,
    gate: tuple[int, int] | None = None,
    gifts: list[int] | None = None,
) -> None:
    """Writes checked values (check_*): the sectors in order (ids 1..N: rows past N go, missing
    ones come), the price when it is given and changed and, when they are given, the packs, the
    withdrawal's (days, min), the big sectors' gate (check_gate) and the gifts (check_gifts)."""
    await hold(uow)
    now = [(stars, weight) for _, stars, weight in await wheel(uow)]
    if sectors != now or price not in (None, await uow.settings.get_int(PRICE_KEY)):
        # a save of the other values is not refused for a return it does not change
        await check_live_rtp(uow, sectors=sectors, spin_price=price)
        await check_terms(uow, sectors=sectors, price=price)
    before = _sectors_text(now)
    target, after = "колесо секретной комнаты, звёзды (вес)", _sectors_text(sectors)
    admin_journal.changed(uow, uow.actor, "wheel", target, before, after)
    await uow.wallet.set_sectors(sectors)
    if price is not None and price != await uow.settings.get_int(PRICE_KEY):
        await uow.settings.set(PRICE_KEY, str(price))
    if pack_list is not None:
        await uow.settings.set(PACKS_KEY, ",".join(map(str, pack_list)))
    if window is not None:
        await uow.settings.set(DAYS_KEY, str(window[0]))
        await uow.settings.set(MIN_KEY, str(window[1]))
    if gate is not None:
        await uow.settings.set(TOP_DEPOSIT, str(gate[0]))
        await uow.settings.set(FREE_CAP, str(gate[1]))
    for key, value in zip(GIFTS, gifts, strict=True) if gifts else ():
        await uow.settings.set(key, str(value))
    await uow.flush()
