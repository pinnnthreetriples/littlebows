"""«🎬 Видео › 💎 Премиум»: the list of offers and the card of one (what it is, its state, the
buttons). Only the main admin gets the buttons that change something."""

from shop_bot.db.models.premium import PremiumOffer
from shop_bot.handlers.admin.common import adm, panel
from shop_bot.handlers.admin.tariff_ask import lang_note
from shop_bot.handlers.context import Ctx
from shop_bot.keyboards.builder import cb
from shop_bot.services import admins
from shop_bot.services.lifetime import utc_now
from shop_bot.services.premium_publish import HIDE, PUBLISH, RESTORE, SOLD_OUT, problems
from shop_bot.services.premium_texts import description_of, name_of
from shop_bot.services.pricing import usd
from shop_bot.services.render import BtnSpec, Rendered, Rows

LISTED_MAX = 30
PREVIEW = 300
KIND_NAMES = {"photo": "фото", "animation": "GIF", "video": "видео"}
STATES = {
    "draft": "🕓 черновик: покупатели его не видят",
    "on_sale": "✅ в продаже: покупатели могут его купить",
    "hidden": "🙈 скрыт: покупатели его не видят, купить нельзя",
    "sold_out_manual": "🔥 показан как «Распродано»: купить нельзя",
}
MARKS = {"draft": "🕓", "on_sale": "✅", "hidden": "🙈", "sold_out_manual": "🔥"}


def premium_cb(action: str = "list", item_id: int = 0, value: str = "") -> str:
    return adm("premium", action, item_id, value=value)


def is_main(ctx: Ctx) -> bool:
    return admins.is_main(ctx.config, ctx.user_id)


async def list_panel(ctx: Ctx) -> Rendered:
    offers = list(reversed(await ctx.uow.premium.all()))
    counts = await ctx.uow.premium.counts()
    on = await ctx.uow.settings.get_bool("premium_sales")
    lines = [
        "🎬 Видео › 💎 Премиум",
        "",
        f"💎 Продажи премиума: {'включены' if on else 'выключены (покупатели видят «раскуплено»)'}",
        "",
        "Каждый пост премиум-канала — отдельный выпуск со своей ценой и тиражом. Новый выпуск "
        "создаётся черновиком: покупатели его не видят, пока вы не нажмёте «Опубликовать».",
        "🕓 черновик · ✅ в продаже · 🙈 скрыт · 🔥 «Распродано» вручную",
    ]
    if not offers:
        lines += ["", "Выпусков пока нет: они появятся, когда в премиум-канал придёт видео."]
    rows: Rows = []
    for offer in offers[:LISTED_MAX]:
        sold = await ctx.uow.premium.sold_count(offer.id)
        label = f"{MARKS[offer.status]} {name_of(offer)} · {sold}/{offer.stock_total}"
        rows.append([cb(label, premium_cb("item", offer.id))])
    if len(offers) > LISTED_MAX:
        lines.append(f"…показаны последние {LISTED_MAX} из {len(offers)}")
    if counts.get("refund_due"):
        rows.append([cb(f"⚠️ К возврату ({counts['refund_due']})", premium_cb("owed"))])
    rows.append([cb("⬅️ Видео", adm("videos"))])
    return panel("\n".join(lines), rows)


def _media_line(offer: PremiumOffer) -> str:
    if not offer.media_file_id:
        return "🖼 Медиа: нет (покупатель видит карточку без картинки)"
    extra = (", спойлер" if offer.media_spoiler else "") + (
        ", текст над медиа" if offer.media_caption_above else ""
    )
    return f"🖼 Медиа: {KIND_NAMES.get(offer.media_kind, 'фото')}{extra}"


def _preview(offer: PremiumOffer) -> str:
    text = description_of(offer)[0].strip()
    return (text[:PREVIEW] + "…") if len(text) > PREVIEW else text or "(пусто)"


async def _lines(ctx: Ctx, offer: PremiumOffer) -> list[str]:
    now = utc_now()
    counts = await ctx.uow.premium.counts(offer.id)
    link = await ctx.uow.videos.get(offer.link_id)
    held = await ctx.uow.premium.committed(offer.id, now) - counts.get("sold", 0)
    left = await ctx.uow.premium.left(offer, now)
    lines = [f"💎 {name_of(offer)}", f"Состояние: {STATES[offer.status]}"]
    if offer.status in ("draft", "hidden"):
        missing = problems(offer, link)
        lines.append(
            "Чтобы опубликовать, нужно: " + ", ".join(missing) + "."
            if missing
            else "Готов: «Опубликовать» сразу откроет покупку всем покупателям Telegram."
        )
    lines += [
        f"🎞 Видео: {link.url if link else 'не найдено'}",
        f"⭐ Цена: {offer.price_stars or 'не задана'}",
        f"💲 Цена: {usd(offer.price_cents) if offer.price_cents else 'не задана'}",
        f"📦 Тираж: {offer.stock_total} · продано {counts.get('sold', 0)} · в резерве {held} "
        f"· осталось {left}",
        _media_line(offer),
        *lang_note(),
        "",
        "Описание:",
        _preview(offer),
    ]
    return lines


def _status_row(offer: PremiumOffer) -> list[BtnSpec]:
    item = offer.id
    if offer.status in ("draft", "hidden"):
        return [cb("🚀 Опубликовать", premium_cb("publish_ask", item), "success")]
    first = (
        cb("🔥 Показать «Распродано»", premium_cb(SOLD_OUT, item))
        if offer.status == "on_sale"
        else cb("↩️ Вернуть в продажу", premium_cb(RESTORE, item), "success")
    )
    return [first, cb("🙈 Скрыть", premium_cb(HIDE, item))]


def _edit_rows(offer: PremiumOffer) -> Rows:
    item = offer.id
    return [
        [cb("✏️ Название", premium_cb("name", item)), cb("✏️ Описание", premium_cb("text", item))],
        [cb("🖼 Медиа", premium_cb("media", item))],
        [cb("✏️ Цена ⭐", premium_cb("stars", item)), cb("✏️ Цена $", premium_cb("cents", item))],
        [cb("📦 Тираж", premium_cb("stock", item)), cb("➕ Догрузить", premium_cb("more", item))],
        _status_row(offer),
    ]


async def card_panel(ctx: Ctx, offer: PremiumOffer, note: str = "") -> Rendered:
    counts = await ctx.uow.premium.counts(offer.id)
    owed, sold = counts.get("refund_due", 0), counts.get("sold", 0)
    rows = _edit_rows(offer) if is_main(ctx) else []
    rows.append([cb(f"🧾 Покупатели ({sold})", premium_cb("buyers", offer.id))])
    if owed:
        rows.append([cb(f"⚠️ К возврату ({owed})", premium_cb("owed", offer.id))])
    rows.append([cb("⬅️ К выпускам", premium_cb())])
    return panel(note + "\n".join(await _lines(ctx, offer)), rows)


def confirm_panel(offer: PremiumOffer) -> Rendered:
    text = (
        f"🚀 Опубликовать «{name_of(offer)}»?\n\n"
        f"Покупатели смогут купить выпуск сразу: ⭐ {offer.price_stars} или "
        f"{usd(offer.price_cents)}, тираж {offer.stock_total}. Он появится в «💎 Премиум видео». "
        "Ждущим уведомления сейчас не уходят."
    )
    rows: Rows = [
        [cb("✅ Да, опубликовать", premium_cb(PUBLISH, offer.id), "success")],
        [cb("Отмена", premium_cb("item", offer.id))],
    ]
    return panel(text, rows)
