"""The questions of the premium offer's card (name, description, prices, edition, media) and the
checks every change goes through: only the main admin changes an offer."""

from shop_bot.db.models.premium import PremiumOffer
from shop_bot.handlers.admin.common import AdminInput, panel, send_copy
from shop_bot.handlers.admin.game_ask import ask
from shop_bot.handlers.admin.premium_offer_card import KIND_NAMES, is_main, premium_cb
from shop_bot.handlers.admin.tariff_ask import NAME_MAX, with_note
from shop_bot.handlers.context import Ctx
from shop_bot.keyboards.builder import cb
from shop_bot.services.entities import load_entities, utf16_len
from shop_bot.services.errors import Notice
from shop_bot.services.media_upload import MAX_BYTES
from shop_bot.services.premium_texts import description_of, name_of
from shop_bot.services.pricing import usd
from shop_bot.services.render import Rendered, Rows

DESCRIPTION_MAX = 700  # the card shows it under the name and the prices, within one caption
STOCK_MAX = 10_000
UNSET = "не задана"


def main_only(ctx: Ctx) -> None:
    if not is_main(ctx):
        raise Notice("Выпуски меняет только главный админ.")


async def get_offer(ctx: Ctx, offer_id: int) -> PremiumOffer:
    offer = await ctx.uow.premium.get(offer_id)
    if offer is None:
        raise Notice("Выпуск не найден.")
    return offer


def parse_count(raw: str, what: str) -> int:
    text = raw.strip()
    if not text.isdigit() or not 1 <= int(text) <= STOCK_MAX:
        raise Notice(f"{what}: целое число от 1 до {STOCK_MAX}.")
    return int(text)


def _prompts(offer: PremiumOffer) -> dict[str, str]:
    stars = offer.price_stars or UNSET
    dollars = usd(offer.price_cents) if offer.price_cents else UNSET
    return {
        "name": with_note(f"Название выпуска (до {NAME_MAX} символов). Сейчас: {name_of(offer)}"),
        "stars": f"Цена в звёздах Telegram: целое число, например 160. Сейчас: {stars}.",
        "cents": f"Цена в долларах (CryptoBot), например 2, 2.5 или 1,99. Сейчас: {dollars}.",
        "stock": (
            f"Тираж: сколько всего копий в продаже (1–{STOCK_MAX}). Меньше, чем уже продано и "
            f"зарезервировано, поставить нельзя. Сейчас: {offer.stock_total}."
        ),
        "more": (
            f"Сколько копий добавить к тиражу (сейчас {offer.stock_total}, всего не больше "
            f"{STOCK_MAX}). Идущие покупки это не задевает."
        ),
    }


async def ask_value(ctx: Ctx, action: str, offer: PremiumOffer) -> Rendered:
    """The question of the card button `action`; the next message is the answer."""
    main_only(ctx)
    cancel = premium_cb("item", offer.id)
    return await ask(ctx, f"premium_{action}", _prompts(offer)[action], cancel, offer_id=offer.id)


async def ask_description(ctx: Ctx, offer: PremiumOffer) -> Rendered:
    """The description is asked with its current text sent above, to copy and correct."""
    main_only(ctx)
    text, raw = description_of(offer)
    prompt = with_note(
        "Описание выпуска: его увидит покупатель на карточке под названием и ценой. Пришлите "
        "новый текст одним сообщением, жирный, курсив, ссылки и премиум-эмодзи сохранятся.\n"
        f"До {DESCRIPTION_MAX} символов; «-» уберёт описание."
    )
    cancel = premium_cb("item", offer.id)
    screen = await ask(ctx, "premium_text", prompt, cancel, offer_id=offer.id)
    await send_copy(ctx, screen, Rendered(text=text, entities=load_entities(raw)))
    return screen


def _media_status(offer: PremiumOffer) -> str:
    size = utf16_len(description_of(offer)[0])
    if not offer.media_file_id:
        return f"Медиа: нет. Описание: {size} знаков."
    extra = ", спойлер" if offer.media_spoiler else ""
    place = "над" if offer.media_caption_above else "под"
    kind = KIND_NAMES.get(offer.media_kind, "фото")
    return f"Медиа: {kind}{extra}. Текст {place} медиа. Описание: {size} знаков."


def _media_rows(offer: PremiumOffer) -> Rows:
    if not offer.media_file_id:
        return []
    spoiler = "вкл" if offer.media_spoiler else "выкл"
    place = "⬇️ Текст под медиа" if offer.media_caption_above else "⬆️ Текст над медиа"
    return [
        [cb("🗑 Убрать медиа", premium_cb("mdrop", offer.id), "danger")],
        [cb(f"🙈 Спойлер: {spoiler}", premium_cb("mspoiler", offer.id))],
        [cb(place, premium_cb("mabove", offer.id))],
    ]


async def ask_media(ctx: Ctx, offer: PremiumOffer) -> Rendered:
    """The media panel: the next photo, GIF or video becomes the picture of the card."""
    main_only(ctx)
    cancel = premium_cb("item", offer.id)
    await ctx.state.set_state(AdminInput.value)
    await ctx.put(admin_input={"kind": "premium_media", "cancel": cancel, "offer_id": offer.id})
    limit = MAX_BYTES // 1024 // 1024
    text = (
        f"🖼 Медиа выпуска «{name_of(offer)}»: пришлите фото, GIF или видео (до {limit} МБ) "
        "одним сообщением. Покупатель видит его над текстом карточки. GIF и видео можно "
        "прислать и файлом: .gif, .mp4, .webm, .mov. У распроданного выпуска медиа "
        "скрывается спойлером само.\n\n" + _media_status(offer)
    )
    return panel(text, [*_media_rows(offer), [cb("Отмена", cancel)]])
