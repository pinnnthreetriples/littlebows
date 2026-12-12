"""The picture over «🎬 Купить видео» (services/cards/videos.py), shown at once.

The card holds only what is the same for every buyer — the price and the owner's numbers
«Купили сегодня», «В наличии», «Купили за месяц» — so there is one picture per language. The background
job (`warm`) draws it for every language the users speak, uploads it to the main admin's chat
without a sound and deletes the message there; the file id is kept in the database. A buyer's
screen then goes out by that file id: nothing is drawn or uploaded while the buyer waits. A
change of the price or the numbers gives a new picture within a tick of the job."""

import asyncio
import logging
from contextlib import suppress
from dataclasses import replace

from aiogram import Bot
from aiogram.exceptions import TelegramAPIError
from aiogram.types import BufferedInputFile

from shop_bot.config import Settings
from shop_bot.repos.uow import Uow
from shop_bot.services import uploads
from shop_bot.services.cards.videos import VideoCard, render
from shop_bot.services.i18n import BASE, LANGS, current, t, using
from shop_bot.services.render import Media, Rendered
from shop_bot.services.video_counts import values
from shop_bot.services.videos import terms

log = logging.getLogger(__name__)
PREFIX = "videos"
# The card's fonts have Latin and Cyrillic letters only; the other languages get it in English.
OTHER_SCRIPT = {"ar"}
# What Telegram takes under a photo, in UTF-16 units (an emoji is two): a longer text goes
# without the picture rather than being refused with it.
CAPTION_LIMIT = 1024
_failed: set[str] = set()  # keys the upload failed for: tried again after a restart only


def forget_failed() -> None:
    _failed.clear()


def drawn_lang(lang: str) -> str:
    return "en" if lang in OTHER_SCRIPT else lang


async def video_card(uow: Uow) -> VideoCard:
    """The card in the current language, from the owner's numbers."""
    with using(drawn_lang(current())):
        stars = (await terms(uow)).price_stars
        numbers = await values(uow)
        tiles = ((t("В наличии"), numbers["stock"]), (t("Купили за месяц"), numbers["bought"]))
        return VideoCard(
            badge=t("ВИДЕО"),
            heading=t("Купить видео"),
            subtitle=t("{stars} Stars за видео · без повторов", stars=stars),
            today_label=t("Купили сегодня"),
            today=numbers["today"],
            unit=t("видео"),
            tiles=tuple(tile for tile in tiles if tile[1]),
            note=t("Выдача сразу после оплаты"),
        )


async def card_media(uow: Uow) -> Media:
    """The picture for the screen: its file id when it was uploaded (the usual case), else the
    drawn bytes, uploaded with the screen."""
    card = await video_card(uow)
    key = card.key(PREFIX)
    file_id = uploads.known(key) or await uow.drawn.get(key)
    if file_id is not None:
        uploads.remember(key, file_id)
        return Media(file_id)
    return Media(key, upload=await asyncio.to_thread(render, card))


async def with_card(uow: Uow, screen: Rendered) -> Rendered:
    """The screen with the card over its text. A picture the owner put on the screen stays
    hers, and a card that cannot be drawn leaves the screen as it was, never broken."""
    if screen.media is not None or len(screen.text.encode("utf-16-le")) // 2 > CAPTION_LIMIT:
        return screen
    try:
        media = await card_media(uow)
    except (OSError, ValueError) as error:
        log.warning("The videos card was not drawn, the screen goes without it: %s", error)
        return screen
    return replace(screen, media=media)


async def warm(uow: Uow, bot: Bot, config: Settings) -> None:
    """Uploads the card of every language the users speak that was not uploaded yet."""
    chat = config.main_admin_id
    if chat is None:
        return
    langs = {drawn_lang(lang) for lang in await uow.users.languages() if lang in LANGS}
    for lang in sorted(langs | {BASE}):
        with using(lang):
            card = await video_card(uow)
        key = card.key(PREFIX)
        if key in _failed or await uow.drawn.get(key):
            continue
        file_id = uploads.known(key) or await _upload(bot, chat, card, key)
        if file_id is not None:
            uploads.remember(key, file_id)
            await uow.drawn.put(key, file_id)
            await uow.commit()


async def _upload(bot: Bot, chat: int, card: VideoCard, key: str) -> str | None:
    try:
        data = await asyncio.to_thread(render, card)
        sent = await bot.send_photo(
            chat, BufferedInputFile(data, "card.png"), disable_notification=True
        )
    except (TelegramAPIError, OSError, ValueError) as error:
        _failed.add(key)
        log.warning("The videos card %s was not uploaded: %s", key, error)
        return None
    with suppress(TelegramAPIError):
        await bot.delete_message(chat, sent.message_id)
    return sent.photo[-1].file_id if sent.photo else None
