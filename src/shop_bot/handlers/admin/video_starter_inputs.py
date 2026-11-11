"""Validation and channel-only import for the starter editor."""

import re

from aiogram.types import Message

from shop_bot.db.models.videos import VideoLink
from shop_bot.handlers.admin.videos import _cache_forwarded, _links
from shop_bot.handlers.context import Ctx
from shop_bot.repos.video_starter import CHANNEL, COUNT
from shop_bot.services.channel_posts import parse_post, resolve_channel_urls
from shop_bot.services.errors import Notice
from shop_bot.services.video_starter import verified


async def validate(ctx: Ctx, links: list[VideoLink], count: int | None = None) -> None:
    if not await ctx.uow.settings.get(CHANNEL):
        raise Notice("Сначала подключите второй канал.")
    count = count if count is not None else await ctx.uow.settings.get_int(COUNT)
    if count < 1 or len(links) < count or any(not v.active for v in links[:count]):
        raise Notice(f"Добавьте и расставьте не менее {count} активных видео.")
    inventory = {v.id for v in await ctx.uow.video_starter.inventory()}
    if any(v.id not in inventory for v in links[:count]):
        raise Notice("В последовательности есть видео другого канала. Задайте порядок заново.")
    if not verified(links[:count]):
        raise Notice(
            "Нужно получить сами видео и проверить повторы. Перешлите выбранные посты боту "
            "или опубликуйте видео заново в подключённом канале."
        )


async def channel_urls(ctx: Ctx, urls: list[str]) -> list[str]:
    channel = await ctx.uow.settings.get(CHANNEL)
    if not channel:
        raise Notice("Сначала подключите второй канал.")
    urls = await resolve_channel_urls(ctx.bot, urls)
    if any(not (post := parse_post(url)) or str(post[0]) != channel for url in urls):
        raise Notice("Все видео должны быть из выбранного второго канала.")
    return urls


async def import_videos(ctx: Ctx, message: Message) -> int:
    urls = await channel_urls(ctx, await _links(message, ctx))
    added = await ctx.uow.videos.add_links(urls)
    await _cache_forwarded(message, ctx.uow)
    return added


async def parse_sequence(ctx: Ctx, raw: str) -> list[VideoLink]:
    if raw == "0":
        return []
    tokens = [s for s in re.split(r"[,\s]+", raw) if s]
    channel = await ctx.uow.settings.get(CHANNEL)
    if not tokens or len(tokens) > 1000:
        raise Notice("Пришлите от 1 до 1000 номеров постов или ссылок.")
    urls = [
        f"https://t.me/c/{channel.removeprefix('-100')}/{t}" if t.isdecimal() else t for t in tokens
    ]
    urls = await channel_urls(ctx, urls)
    inventory = await ctx.uow.video_starter.inventory()
    links = await ctx.uow.video_starter.resolve(urls)
    allowed = {v.id for v in inventory if v.active}
    if len(links) != len(urls) or any(link.id not in allowed for link in links):
        raise Notice("Сначала добавьте все эти видео и проверьте, что они активны.")
    if len({v.id for v in links}) != len(links):
        raise Notice("Одно видео нельзя указать дважды.")
    return links


async def sequence_text(ctx: Ctx, message: Message) -> str:
    if message.document is None:
        return (message.text or "").strip()
    if (message.document.file_size or 0) > 128 * 1024:
        raise Notice("Список больше 128 КБ. Укажите не более 1000 видео.")
    data = await ctx.bot.download(message.document)
    if data is None:
        raise Notice("Не удалось прочитать список. Пришлите .txt в UTF-8.")
    try:
        return data.read().decode("utf-8-sig").strip()
    except UnicodeDecodeError as error:
        raise Notice("Пришлите текстовый .txt-файл в UTF-8.") from error
