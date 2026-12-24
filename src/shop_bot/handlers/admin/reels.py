"""«🎰 Барабаны»: the slot game apart from the wheel's editor. Its switch, its prizes (a line of
symbols and what it pays), what they give a bought try, and its limits."""

from shop_bot.db.models.reels import ReelPrize
from shop_bot.handlers.admin.common import back, panel
from shop_bot.handlers.admin.reels_common import percent, prize_text, reel_cb
from shop_bot.handlers.context import Ctx
from shop_bot.keyboards.builder import cb
from shop_bot.services.games.reels import editor, fund, limits
from shop_bot.services.games.reels.terms import SWITCH
from shop_bot.services.render import Rendered, Rows

# A setting's key -> (the button, its unit, what 0 reads as, what it means).
SETTINGS = {
    "reels_week_stars_cap": (
        "🛡 Звёзды на игрока в неделю",
        " ⭐",
        "без лимита",
        "Сколько звёзд один игрок может выиграть за 7 дней бесплатными и выигранными билетами. "
        "Приз сверх этого не выпадает; купленных билетов это не касается.",
    ),
    "reels_week_video_cap": (
        "🎬 Видео на игрока в неделю",
        "",
        "без лимита",
        "Сколько видео один игрок может выиграть за 7 дней бесплатными и выигранными билетами. "
        "Приз сверх этого не выпадает; купленных билетов это не касается.",
    ),
    "reels_day_tries_cap": (
        "🎟 Выигранных билетов в день",
        "",
        "без лимита",
        "Сколько билетов один игрок может выиграть за день (с 00:00 по Москве) бесплатными и "
        "выигранными билетами. Приз сверх этого не выпадает; купленных билетов это не касается.",
    ),
    "reels_big_stars": (
        "💥 Крупный приз от",
        " ⭐",
        "нет крупных",
        "Предохранитель: приз в столько звёзд и больше считается крупным. Он выпадает только с "
        "купленным билетом и только пока его покрывает доход игры.",
    ),
    "reels_fund_pct": (
        "🏦 Доля дохода на крупные",
        "%",
        "0%",
        "Берётся эта доля от звёзд, заплаченных игроками за игру, минус все уже выигранные в ней "
        "звёзды. Крупный приз выпадает, только если остатка хватает на него целиком.",
    ),
}


def shown(key: str, value: int) -> str:
    _label, unit, zero, _about = SETTINGS[key]
    return f"{value}{unit}" if value or key == "reels_fund_pct" else zero


def _bought_lines(look: editor.Outlook) -> list[str]:
    back_share = (
        "не посчитать: выигранные билеты не кончаются"
        if look.rtp is None
        else f"{percent(look.rtp)} его цены (можно не больше {percent(editor.MAX_RTP)})"
    )
    spin = look.bought
    return [
        f"Купленный билет: выигрывает в {percent(spin.hit)} прокрутов.",
        f"Возвращает {back_share}.",
        f"В среднем за прокрут: {spin.stars:.2f} ⭐, {spin.videos:.2f} видео, "
        f"{spin.tries:.2f} билета.",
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


async def list_panel(ctx: Ctx) -> Rendered:
    on = await ctx.uow.settings.get_bool(SWITCH)
    prizes = await ctx.uow.reels.prizes.all()
    look = await editor.outlook(ctx.uow, prizes)
    text = [
        f"🎰 Барабаны — {'✅ включены' if on else '⛔ выключены'}",
        "Страницы игры ещё нет: даже включённую игру игроки пока не увидят.",
        "",
        "У приза два шанса: первый — для бесплатных и выигранных билетов, «куп.» — для купленных.",
    ]
    if not prizes:
        text.append(
            "Призов пока нет. Начните с приза «Пусто», потом добавляйте выигрыши: с одними "
            "выигрышами отдача выйдет слишком большой."
        )
    text += ["", *_bought_lines(look), "", "Настройки:"]
    rows: Rows = [[cb("⛔ Выключить" if on else "✅ Включить", reel_cb("switch"))]]
    rows[0].append(cb("📊 Статистика", reel_cb("stats")))
    rows += _prize_rows(prizes, look)
    rows.append([cb("➕ Приз", reel_cb("add"), "success")])
    for key, (label, _unit, _zero, about) in SETTINGS.items():
        value = shown(key, await ctx.uow.settings.get_int(key))
        text.append(f"• {label}: {value}. {about}")
        rows.append([cb(f"{label}: {value}", reel_cb("set", value=key))])
    big = await fund.big_open(ctx.uow)
    text += ["", f"Сейчас в запасе на крупные призы: {big.fund} ⭐."]
    rows.append(back("games"))
    return panel("\n".join(text), rows)


async def _never(ctx: Ctx, prize: ReelPrize) -> list[str]:
    """Says that free and won tries cannot draw this prize at all, whatever its weight: it is big,
    or by itself over a player's cap."""
    if not prize.weight:
        return []
    big = await fund.big_open(ctx.uow)
    if not big.payable(prize.kind, prize.amount, editor.FREE):
        why = "он крупный"
    elif limits.over(prize.kind, prize.amount, await limits.caps_now(ctx.uow), limits.Won()):
        why = "он больше лимита на игрока"
    else:
        return []
    return [f"⚠️ Бесплатными и выигранными билетами этот приз не выпадет: {why}."]


async def prize_panel(ctx: Ctx, prize: ReelPrize) -> Rendered:
    prizes = await ctx.uow.reels.prizes.all()
    look = await editor.outlook(ctx.uow, prizes)
    at = next(i for i, one in enumerate(prizes) if one.id == prize.id)
    text = "\n".join(
        [
            f"🎰 {prize_text(prize)}",
            f"Бесплатные и выигранные билеты: вес {prize.weight}, шанс "
            f"{percent(look.free.chances[at])}.",
            f"Купленные билеты: вес {prize.paid_weight}, шанс {percent(look.bought.chances[at])}.",
            *await _never(ctx, prize),
            "",
            *_bought_lines(look),
        ]
    )
    weights: Rows = [
        [
            cb("✏️ Вес", reel_cb("weight", prize.id)),
            cb("✏️ Вес для купленных", reel_cb("paid", prize.id)),
        ],
        [cb("🗑 Удалить приз", reel_cb("del", prize.id), "danger")],
        [cb("⬅️ К барабанам", reel_cb("list"))],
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
