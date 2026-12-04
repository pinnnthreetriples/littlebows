"""The typed inputs of «🎬 Видео» in Discord, as modals: the links of videos to take off sale, the
prices, the Telegram channels and the beginners' offer (`handlers/admin/video_*.py` with the
text from the form instead of a message). A forwarded post or a file cannot be typed, so the
import of the beginners' videos stays in Telegram."""

import re

from shop_bot.discord_ui.admin.fit import finalize
from shop_bot.discord_ui.admin.forms import FORMS, SPLIT, Form, form
from shop_bot.discord_ui.admin.registry import asection
from shop_bot.discord_ui.admin.videos import TELEGRAM_ONLY, archive_panel
from shop_bot.discord_ui.reply import Reply
from shop_bot.handlers.admin.common import SECTIONS
from shop_bot.handlers.admin.video_archive import PREMIUM_REMOVAL
from shop_bot.handlers.admin.video_channels import set_channel
from shop_bot.handlers.admin.video_prices import ASKS, _parse, prices_panel
from shop_bot.handlers.admin.video_sources import (
    PROMPTS,
    card,
    replace_confirmation,
)
from shop_bot.handlers.admin.video_starter import (
    COUNT_MAX,
    save_count,
    save_order,
)
from shop_bot.handlers.admin.video_starter import (
    card as starter_card,
)
from shop_bot.handlers.context import Ctx as TgCtx
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.repos.uow import Uow
from shop_bot.repos.video_removal import VideoRemovalBlocked
from shop_bot.repos.video_roles import PremiumRemovalBlocked
from shop_bot.repos.video_starter import COUNT
from shop_bot.services.channel_posts import extract_ranges, resolve_channel_urls
from shop_bot.services.errors import Notice as ServiceNotice

LINK = re.compile(r"https?://\S+")
SOURCES = tuple(PROMPTS.values())  # the modal's arg is the place: see `sources`

SPLIT.update({"video_setting": "key", "video_starter": "action"})
FORMS.update(
    {
        "video_del": Form(
            "Снять видео с продажи",
            "Ссылки на видео",
            "по одной в строке: ссылки на сообщения канала-архива",
            paragraph=True,
            length=4000,
        ),
        "video_setting.video_price_cents": Form(
            "Цена видео", "Доллары за одно видео", "например 1, 0.5 или 2,50"
        ),
        "video_setting.video_price_stars": Form(
            "Цена видео", "Звёзды Telegram за одно видео", "целое число, например 80"
        ),
        "video_setting.video_options": Form(
            "Кнопки количества", "Количество через запятую", "например: 1, 5"
        ),
        "video_setting.video_min": Form("Минимум", "Наименьшее своё количество", "от 1"),
        "video_setting.video_max": Form("Максимум", "Наибольшее своё количество", "от 1"),
        "video_source": Form(
            "Канал Telegram", "ID или @username", "-100… или @username; 0 — отключить"
        ),
        "video_starter.count": Form(
            "Видео новичкам", "Сколько первых видео выдавать", f"от 1 до {COUNT_MAX}"
        ),
        "video_starter.order": Form(
            "Порядок выдачи",
            "Номера постов канала новичков",
            "через пробел или запятую; 0 — очистить",
            paragraph=True,
            length=4000,
        ),
    }
)


def links_in(text: str) -> list[str]:
    """The links of a typed text: post ranges and every http(s) address in it."""
    ranges, rest = extract_ranges(text)
    found = [*ranges, *(link[:512] for link in LINK.findall(rest))]
    if not found:
        raise ServiceNotice("Не нашёл ни одной ссылки http(s)://")
    return found


@form("video_del")
async def on_delete(tg: TgCtx, _arg: int, text: str) -> Reply:
    links = await resolve_channel_urls(tg.bot, links_in(text), allow_unsupported=True)
    try:
        removed = await tg.uow.videos.remove_links(links)
    except PremiumRemovalBlocked as error:
        await tg.uow.rollback()
        raise ServiceNotice(PREMIUM_REMOVAL.format(count=error.count)) from error
    except VideoRemovalBlocked as error:
        await tg.uow.rollback()
        raise ServiceNotice(
            "Удаление отменено целиком: видео нужны стартовым подборкам "
            f"(в подборке: {error.offer_videos}, покупателей с незавершёнными: {error.buyers})."
        ) from error
    await tg.uow.commit()
    count = await tg.uow.videos.count()
    note = f"Снято с продажи: {removed} из {len(links)}, в Telegram-архиве {count}.\n\n"
    return finalize(await archive_panel(tg, note))


async def _price_default(uow: Uow, key: str) -> str:
    return await uow.settings.get(key) if key in ("video_options", "video_min", "video_max") else ""


@asection("video_prices")
async def prices(tg: TgCtx, data: AdmCb) -> Reply:
    reply = await SECTIONS["video_prices"](tg, data)
    pending = await tg.get("admin_input")
    if pending and pending.get("kind") == "video_setting":
        shown = await _price_default(tg.uow, str(pending["key"]))
        await tg.put(admin_input={**pending, "default": shown})
    return reply


def _setting(key: str) -> None:
    async def work(tg: TgCtx, _arg: int, text: str) -> Reply:
        await tg.uow.settings.set(key, await _parse(tg, key, text))
        await tg.uow.flush()
        return finalize(await prices_panel(tg))

    form(f"video_setting.{key}")(work)


for _key in ASKS:
    _setting(_key)


@form("video_source")
async def on_source(tg: TgCtx, arg: int, text: str) -> Reply:
    key, _, mode = SOURCES[arg]
    if mode == "replace":
        return finalize(await replace_confirmation(tg, text))
    await set_channel(tg, text, key)
    await tg.uow.flush()
    return finalize(await card(tg, "✅ Сохранено.\n\n"))


@asection("video_starter")
async def starter(tg: TgCtx, data: AdmCb) -> Reply:
    if data.action == "import":
        raise ServiceNotice("Видео канала новичков добавляют пересылкой постов. " + TELEGRAM_ONLY)
    reply = await SECTIONS["video_starter"](tg, data)
    pending = await tg.get("admin_input")
    if pending and pending.get("kind") == "video_starter":
        await tg.put(admin_input={**pending, "default": await _starter_default(tg, pending)})
    return reply


async def _starter_default(tg: TgCtx, pending: dict) -> str:
    if pending["action"] == "count":
        return str(await tg.uow.settings.get_int(COUNT))
    links = (await tg.uow.video_starter.sequence())[:100]
    numbers = await tg.uow.video_starter.post_numbers(links)
    return ", ".join(str(numbers.get(v.id, v.id)) for v in links)


@form("video_starter.count")
async def on_count(tg: TgCtx, _arg: int, text: str) -> Reply:
    await save_count(tg, text)
    await tg.uow.commit()
    return finalize(await starter_card(tg, "✅ Сохранено."))


@form("video_starter.order")
async def on_order(tg: TgCtx, _arg: int, text: str) -> Reply:
    await save_order(tg, text)
    await tg.uow.commit()
    return finalize(await starter_card(tg, "✅ Сохранено."))
