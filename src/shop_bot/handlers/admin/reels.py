"""«🎰 Барабаны»: the slot game apart from the wheel's editor. Its switch, its prizes (a line of
symbols and what it pays), what they give a try, the gears and the limits. Every admin sees it; only
the main one changes anything (services/main_only.py), so the others get no buttons to press."""

from shop_bot.db.models.reels import ReelPrize
from shop_bot.handlers.admin.common import back, panel
from shop_bot.handlers.admin.reels_common import OFF, ON, percent, prize_text, reel_cb
from shop_bot.handlers.context import Ctx
from shop_bot.keyboards.builder import cb
from shop_bot.services import admins
from shop_bot.services.games.policy import BOUGHT
from shop_bot.services.games.reels import editor, fund, gears, limits, terms
from shop_bot.services.games.reels.economics import FREE, Average
from shop_bot.services.games.reels.rules import never
from shop_bot.services.games.reels.terms import LIMITS, SWITCH
from shop_bot.services.games.tries import price
from shop_bot.services.pricing import usd
from shop_bot.services.render import BtnSpec, Rendered, Rows

# A setting's key -> (the button, its unit, what 0 reads as, what it means).
SETTINGS = {
    "reels_week_stars_cap": (
        "🛡 Звёзды на игрока в неделю",
        " ⭐",
        "без лимита",
        "Сколько звёзд один игрок может выиграть за 7 дней бесплатными и выигранными попытками. "
        "Приз сверх этого не выпадает; купленных попыток это не касается.",
    ),
    "reels_week_video_cap": (
        "🎬 Видео на игрока в неделю",
        "",
        "без лимита",
        "Сколько видео один игрок может выиграть за 7 дней бесплатными и выигранными попытками. "
        "Приз сверх этого не выпадает; купленных попыток это не касается.",
    ),
    "reels_day_tries_cap": (
        "🎟 Выигранных попыток в день",
        "",
        "без лимита",
        "Сколько попыток один игрок может выиграть за день (с 00:00 по Москве) бесплатными и "
        "выигранными попытками. Приз сверх этого не выпадает; купленных попыток это не касается.",
    ),
    "reels_big_stars": (
        "💥 Крупный приз от",
        " ⭐",
        "нет крупных",
        "Предохранитель: приз в столько звёзд и больше считается крупным. Он выпадает только с "
        "купленной попыткой и только пока его покрывают звёзды, потраченные в барабанах.",
    ),
    "reels_fund_pct": (
        "🏦 Доля потраченного на крупные",
        "%",
        "0%",
        "Берётся эта доля от звёзд, потраченных в барабанах, минус звёзды, уже выигранные "
        "купленными попытками. Крупный приз выпадает, только если остатка хватает на него целиком. "
        "Прокруты админов не считаются.",
    ),
}

GEARS_ABOUT = (
    f"Они вылетают после каждого {gears.EVERY}-го прокрута. Если в нём выпал крупный приз, видео или "
    "скидка либо попытки кончились — после следующего подходящего. Каждая пойманная добавляет "
    f"{gears.STEP}% к шансу приза следующего прокрута, все {gears.ALL} — приз точно. Добавляют они "
    f"только небольшие призы из таблицы: до {gears.SMALL_STARS} ⭐, скидка до {gears.SMALL_DISCOUNT}% "
    "или купон. Предел "
    "отдачи считается так, будто все шестерёнки пойманы в каждом прокруте: полученные за бесплатные "
    "попытки можно потратить на купленную."
)


NEVER = {"big": "он крупный", "cap": "он больше лимита на игрока"}  # rules.never


def shown(key: str, value: int) -> str:
    _label, unit, zero, _about = SETTINGS[key]
    return f"{value}{unit}" if value or key == "reels_fund_pct" else zero


def _worth(look: editor.Outlook, source: str) -> str:
    """«43.1% цены попытки (10.8 ⭐), если все шестерёнки есть в каждом прокруте — 44.2%; …»: what a try of this
    `source` gives and how much it may."""
    plain, geared = look.plain[source], look.geared[source]
    if plain is None or geared is None:
        return "не посчитать: выигранные попытки не кончаются"
    caught = (
        f", если все шестерёнки есть в каждом прокруте — {percent(geared)}"
        if look.terms.gears
        else ""
    )
    stars = f"{plain * look.terms.price:.1f} ⭐"
    limit = percent(LIMITS[source])
    return f"{percent(plain)} цены попытки ({stars}){caught}; можно не больше {limit}"


def _given(spin: Average) -> str:
    return (
        f"В среднем за прокрут: {spin.stars:.2f} ⭐, {spin.videos:.2f} видео, "
        f"{spin.tries:.2f} попытки."
    )


def _worth_lines(look: editor.Outlook) -> list[str]:
    return [
        f"Купленная попытка: выигрывает в {percent(look.bought.hit)} прокрутов.",
        f"Возвращает {_worth(look, BOUGHT)}.",
        _given(look.bought),
        f"Бесплатная или выигранная: выигрывает в {percent(look.free.hit)} прокрутов.",
        f"Приносит {_worth(look, FREE)}.",
        _given(look.free),
    ]


def _prize_rows(prizes: list[ReelPrize], look: editor.Outlook) -> Rows:
    chances = zip(prizes, look.free.chances, look.bought.chances, strict=True)
    return [
        [
            cb(
                f"{prize_text(prize)} · {percent(free)} / куп. {percent(bought)}",
                reel_cb("item", prize.id),
            )
        ]
        for prize, free, bought in chances
    ]


def _switch(on: bool) -> BtnSpec:
    if on:
        return cb("⛔ Выключить", reel_cb("switch", value=OFF))
    return cb("✅ Включить", reel_cb("switch", value=ON))


async def _cheap_dollars(ctx: Ctx, prizes: list[ReelPrize], look: editor.Outlook) -> list[str]:
    """Warns of a dollar price far below the price in stars: no limit of the game looks at it."""
    cents, _stars = await price(ctx.uow)
    share = terms.cheap_dollars(look.terms, prizes, cents)
    if share is None:
        return []
    return [
        f"⚠️ В долларах попытка стоит {usd(cents)}: за такую цену купленная попытка возвращает "
        f"{percent(share)} (звезда — {terms.STAR_CENTS:g} ¢, как в начальных ценах попытки). Предел "
        f"{percent(LIMITS[BOUGHT])} считается только по цене в звёздах."
    ]


async def list_panel(ctx: Ctx) -> Rendered:
    on = await ctx.uow.settings.get_bool(SWITCH)
    prizes = await ctx.uow.reels.prizes.all()
    look = await editor.outlook(ctx.uow, prizes)
    text = [
        f"🎰 Барабаны — {'✅ включены' if on else '⛔ выключены'}",
        "Игроки видят её, когда включена и «🎡 Игра для всех» в «🍀 Зона удачи», а админы — всегда.",
        "",
        "У приза два шанса: первый — для бесплатных и выигранных попыток, «куп.» — для купленных.",
    ]
    if not prizes:
        text.append(
            "Призов пока нет. Начните с приза «Пусто» и купона, потом добавляйте остальные выигрыши: "
            "без этих двух отдача выйдет слишком большой."
        )
    state = "включены" if look.terms.gears else "выключены"
    text += ["", *_worth_lines(look), *await _cheap_dollars(ctx, prizes, look)]
    text += ["", f"⚙️ Шестерёнки {state}. {GEARS_ABOUT}", "", "Настройки:"]
    change: Rows = [
        [cb("➕ Приз", reel_cb("add"), "success")],
        [cb(f"⚙️ Шестерёнки: {state}", reel_cb("gears", value=OFF if look.terms.gears else ON))],
    ]
    for key, (label, _unit, _zero, about) in SETTINGS.items():
        value = shown(key, await ctx.uow.settings.get_int(key))
        text.append(f"• {label}: {value}. {about}")
        change.append([cb(f"{label}: {value}", reel_cb("set", value=key))])
    main = admins.is_main(ctx.config, ctx.user_id)
    first = [_switch(on)] if main else []
    rows: Rows = [[*first, cb("📊 Статистика", reel_cb("stats"))], *_prize_rows(prizes, look)]
    rows += change if main else []
    big = await fund.big_open(ctx.uow)
    text += ["", f"Сейчас в запасе на крупные призы: {big.fund} ⭐."]
    rows.append(back("games"))
    return panel("\n".join(text), rows)


async def _never(ctx: Ctx, prize: ReelPrize) -> list[str]:
    big = await ctx.uow.settings.get_int(fund.BIG_STARS)
    why = never(prize, big, await limits.caps_now(ctx.uow))
    return (
        [f"⚠️ Бесплатными и выигранными попытками этот приз не выпадет: {NEVER[why]}."]
        if why
        else []
    )


async def prize_panel(ctx: Ctx, prize: ReelPrize) -> Rendered:
    prizes = await ctx.uow.reels.prizes.all()
    look = await editor.outlook(ctx.uow, prizes)
    at = next(i for i, one in enumerate(prizes) if one.id == prize.id)
    text = "\n".join(
        [
            f"🎰 {prize_text(prize)}",
            f"Бесплатные и выигранные попытки: вес {prize.weight}, шанс "
            f"{percent(look.free.chances[at])}.",
            f"Купленные попытки: вес {prize.paid_weight}, шанс {percent(look.bought.chances[at])}.",
            *await _never(ctx, prize),
            "",
            *_worth_lines(look),
        ]
    )
    to_list: Rows = [[cb("⬅️ К барабанам", reel_cb("list"))]]
    if not admins.is_main(ctx.config, ctx.user_id):
        return panel(text, to_list)
    weights: Rows = [
        [
            cb("✏️ Вес", reel_cb("weight", prize.id)),
            cb("✏️ Вес для купленных", reel_cb("paid", prize.id)),
        ],
        [cb("🗑 Удалить приз", reel_cb("del", prize.id), "danger")],
        *to_list,
    ]
    if prize.kind == "empty":
        return panel(text, weights)
    what: Rows = [
        [cb("✏️ Вид приза", reel_cb("kind", prize.id))],
        [cb("✏️ Количество", reel_cb("amount", prize.id))],
        [cb("✏️ Картинка", reel_cb("symbol", prize.id))],
        [cb("✏️ Сколько в ряд и рядов", reel_cb("shape", prize.id))],
    ]
    return panel(text, what + weights)
