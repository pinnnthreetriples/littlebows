"""«🎬 Видео» in Discord: the archive, the channels, the prices, the delivery.

A Discord video is a message in the private archive channel (`/archive_here`; its row is
`video_discord_sources`), so «добавить» is «выложите в канал» and «удалить» is a form with the
message links. The prices, the delivery queue and the beginners' offer are the Telegram
sections themselves; the Telegram channels need the Telegram bot (`NoTelegram` answers when
it is not running). The import from the Mail.ru Cloud makes links for Telegram buyers only."""

from shop_bot.discord_ui.admin.registry import asection
from shop_bot.discord_ui.reply import Reply
from shop_bot.handlers.admin.common import SECTIONS, AdminInput, adm, panel
from shop_bot.handlers.admin.video_archive import archive_cb
from shop_bot.handlers.admin.videos import card_panel
from shop_bot.handlers.context import Ctx as TgCtx
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.repos.video_starter import CHANNEL
from shop_bot.services.channel_posts import CHANNEL_KEY as TELEGRAM_CHANNEL
from shop_bot.services.discord_archive import CHANNEL_KEY as DISCORD_CHANNEL
from shop_bot.services.errors import Notice as ServiceNotice
from shop_bot.services.pricing import usd
from shop_bot.services.render import Rendered

TELEGRAM_ONLY = "Это можно сделать только в Telegram."
HOW_TO_ADD = (
    "Видео в Discord добавляются в канал-архив: выложите видео сообщением в закрытый канал, "
    "и оно сразу пойдёт в продажу; удалите сообщение — видео снимется с продажи. "
    "Канал назначается командой /archive_here, которую админ пишет в нужном канале."
)


async def discord_channel(tg: TgCtx) -> str:
    raw = await tg.uow.settings.get(DISCORD_CHANNEL)
    return f"<#{raw}>" if raw.isdigit() else "не назначен (команда /archive_here)"


async def discord_line(tg: TgCtx) -> str:
    on_sale = await tg.uow.videos.count(platform="dc")
    return f"💬 Discord: канал-архив {await discord_channel(tg)}, на продаже {on_sale}"


@asection("videos")
async def videos(tg: TgCtx, _data: AdmCb) -> Reply:
    screen = await card_panel(tg)
    lines = screen.text.split("\n")
    screen.text = "\n".join([*lines[:4], await discord_line(tg), *lines[4:]])
    return screen


async def archive_panel(tg: TgCtx, note: str = "") -> Rendered:
    orders, revenue = await tg.uow.videos.sold()
    sale = {p: await tg.uow.videos.count(platform=p) for p in ("dc", "tg")}
    text = [
        f"{note}🎬 Видео › Архив" if note else "🎬 Видео › Архив",
        "",
        "Каждое видео — сообщение в канале-архиве Discord или ссылка для Telegram-покупателей; "
        "покупатель получает те, что ему ещё не выдавались.",
        "",
        f"📦 На продаже: Discord {sale['dc']} · Telegram {sale['tg']}",
        f"📊 Продано: {orders} заказов на {usd(revenue)}",
        await discord_line(tg),
    ]
    rows = [
        [cb("➕ Добавить", archive_cb("add"), "success"), cb("➖ Удалить", archive_cb("del"))],
        [cb("⬅️ Видео", adm("videos"))],
    ]
    return panel("\n".join(text), rows)


@asection("video_archive")
async def archive(tg: TgCtx, data: AdmCb) -> Reply:
    if data.action == "add":
        return panel(HOW_TO_ADD, [[cb("⬅️ Архив", archive_cb())]])
    if data.action == "del":
        await _ask_links(tg)
        return panel("", [])
    return await archive_panel(tg)


async def _ask_links(tg: TgCtx) -> None:
    await tg.state.set_state(AdminInput.value)
    await tg.put(admin_input={"kind": "video_del"})


@asection("videos_cloud")
async def cloud(_tg: TgCtx, _data: AdmCb) -> Reply:
    raise ServiceNotice(
        "Импорт из Облака делает ссылки для Telegram-покупателей. "
        "В Discord видео добавляются в канал-архив. " + TELEGRAM_ONLY
    )


async def sources_panel(tg: TgCtx) -> Rendered:
    settings = tg.uow.settings
    telegram = await settings.get(TELEGRAM_CHANNEL) or "не подключён"
    starter = await settings.get(CHANNEL) or "не подключён"
    text = [
        "🎬 Видео › Каналы",
        "",
        "💬 Discord: закрытый канал-архив",
        f"{await discord_channel(tg)} · видео на продаже: {await tg.uow.videos.count(platform='dc')}",
        "Новые видео из него идут в продажу сами. Чтобы назначить другой канал, админ пишет "
        "/archive_here в нём; бот должен видеть канал и читать его историю.",
        "",
        f"📺 Telegram: основной {telegram}, новичков {starter}",
    ]
    rows = [[cb("📺 Каналы Telegram", adm("video_sources", "tg"))], [cb("⬅️ Видео", adm("videos"))]]
    return panel("\n".join(text), rows)


@asection("video_sources")
async def sources(tg: TgCtx, data: AdmCb) -> Reply:
    if data.action == "list":
        return await sources_panel(tg)
    reply = await SECTIONS["video_sources"](tg, data)
    pending = await tg.get("admin_input")
    if pending and pending.get("kind") == "video_source":
        await tg.put(admin_input={**pending, "arg": _source_arg(pending)})
    return reply


def _source_arg(pending: dict) -> int:
    """Which channel and what to do with it: 0 main, 1 a new main one, 2 the beginners'."""
    if pending["key"] == CHANNEL:
        return 2
    return 1 if pending["mode"] == "replace" else 0


# Used as they are: the delivery queue and its lists.
for _name in ("video_delivery", "delivery_list"):
    asection(_name)(SECTIONS[_name])
