"""Putting a premium offer on sale and taking it off: the owner's switches (spec §8.2).

Publishing makes the offer buyable at once: it appears in «💎 Премиум видео» of every Telegram
buyer. It needs a video the bot holds, both prices and an edition. Hiding stops new holds; copies
already held or sold are still given. `after_publish` is where the waiting buyers are told that an
offer came (the next step of the feature); it sends nothing yet."""

import logging

from shop_bot.db.models.premium import PremiumOffer
from shop_bot.db.models.videos import VideoLink
from shop_bot.repos.uow import Uow
from shop_bot.services.errors import Notice
from shop_bot.services.video_starter_scan import has_file

logger = logging.getLogger(__name__)
PUBLISH, HIDE, SOLD_OUT, RESTORE = "publish", "hide", "soldout", "restore"


def problems(offer: PremiumOffer, link: VideoLink | None) -> list[str]:
    """What stops the offer from going on sale (empty: it is ready)."""
    return [
        why
        for why, absent in (
            ("нет названия", not offer.name.strip()),
            ("видео ещё не сохранено в боте (нет файла)", link is None or not has_file(link)),
            ("видео снято с продажи в архиве", link is not None and not link.active),
            ("нет цены в звёздах", offer.price_stars <= 0),
            ("нет цены в долларах", offer.price_cents <= 0),
            ("не задан тираж", offer.stock_total <= 0),
        )
        if absent
    ]


async def after_publish(_uow: Uow, offer: PremiumOffer) -> None:
    """Called once when an offer goes on sale from a draft or from hidden."""
    logger.info("Premium offer %s is on sale", offer.id)


async def _publish(uow: Uow, offer: PremiumOffer) -> str:
    if offer.status == "on_sale":
        raise Notice("Выпуск уже в продаже.")
    link = await uow.videos.get(offer.link_id)
    missing = problems(offer, link)
    if missing:
        raise Notice("Нельзя опубликовать: " + ", ".join(missing) + ".")
    first = offer.status != "sold_out_manual"
    offer.status = "on_sale"
    await uow.flush()
    if first:
        await after_publish(uow, offer)
    return "Выпуск в продаже: покупатели его видят."


async def change(uow: Uow, offer: PremiumOffer, action: str) -> str:
    """Moves the offer to the state `action` asks for; the toast to show. A Notice when the move
    does not make sense (a double tap leaves the offer as it is)."""
    if action in (PUBLISH, RESTORE):
        return await _publish(uow, offer)
    if action == SOLD_OUT and offer.status == "on_sale":
        offer.status = "sold_out_manual"
        return "Покупатели видят выпуск как распроданный."
    if action == HIDE and offer.status in ("on_sale", "sold_out_manual"):
        offer.status = "hidden"
        return "Выпуск скрыт: купить его нельзя, уже оплаченные копии выдаются."
    raise Notice("Это действие сейчас не подходит выпуску.")
