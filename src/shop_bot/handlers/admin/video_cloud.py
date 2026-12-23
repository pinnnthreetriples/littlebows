"""«☁️ Импорт из Облака» in «🎬 Видео › Архив»: a link for every video of a Mail.ru Cloud folder."""

import asyncio
import logging
from typing import Any

from aiogram import Bot
from aiogram.types import Message

from shop_bot.handlers.admin.common import adm, on_input, panel, section
from shop_bot.handlers.admin.game_ask import ask
from shop_bot.handlers.context import Ctx, finish_input
from shop_bot.handlers.ui import put_screen, show
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.services import admin_journal
from shop_bot.services.errors import Notice
from shop_bot.services.mailru_cloud import CloudError, MailruCloud
from shop_bot.services.mailru_import import account, folder_path, import_folder
from shop_bot.services.render import Rendered, Rows

logger = logging.getLogger(__name__)
FOLDER_KEY = "video_cloud_folder"  # the setting that remembers the folder, for «🔄 Обновить»
_tasks: set[asyncio.Task] = set()
# The «запущен» screen is put on once the handler returns; the job waits this long so that a
# quick report (a wrong folder) cannot be overwritten by it.
START_DELAY = 1.0
ASK = (
    "Пришлите путь к папке с видео в вашем Облаке Mail.ru, например /Видео или /Видео/Новые. "
    "Бот сделает отдельную ссылку на каждое видео, и покупатель получит только его, без "
    "папки. Подпапки тоже обходятся. Повторный запуск добавляет только новые видео."
)


def _back() -> Rows:
    return [[cb("⬅️ Архив", adm("video_archive"))]]


async def _credentials(ctx: Ctx) -> tuple[str, str]:
    found = await account(ctx.uow)
    if found is None:
        raise Notice("Сначала укажите логин и пароль: Настройки → ☁️ Облако Mail.ru.")
    return found


async def _settle() -> None:
    await asyncio.sleep(START_DELAY)


async def _run(bot: Bot, maker: Any, chat_id: int, credentials: tuple[str, str], folder: str):
    await _settle()
    try:
        async with MailruCloud(*credentials) as cloud:
            text = (await import_folder(maker, cloud, folder)).text()
    except CloudError as error:
        text = f"☁️ Импорт не удался: {error}"
    except Exception:  # noqa: BLE001 - the admin must get a report whatever broke
        logger.exception("Mail.ru Cloud import failed")
        text = "☁️ Импорт сломался. Подробности в журнале бота."
    await put_screen(bot, chat_id, panel(text, _back()))


def _start(ctx: Ctx, folder: str, credentials: tuple[str, str]) -> Rendered:
    if _tasks:
        raise Notice("Импорт уже идёт. Дождитесь отчёта.")
    task = asyncio.create_task(_run(ctx.bot, ctx.maker, ctx.user_id, credentials, folder))
    _tasks.add(task)
    admin_journal.note(ctx.uow, ctx.user_id, "archive", "запущен импорт из Облака")
    task.add_done_callback(_tasks.discard)
    text = f"☁️ Импорт запущен: папка {folder}. Видео много, так что это может занять время. Пришлю отчёт, когда закончу."
    return panel(text, _back())


@section("videos_cloud")
async def cloud_section(ctx: Ctx, data: AdmCb) -> Rendered:
    credentials = await _credentials(ctx)
    saved = await ctx.uow.settings.get(FOLDER_KEY)
    if data.action == "sync":
        if not saved:
            raise Notice("Папка ещё не выбрана: сначала запустите импорт.")
        return _start(ctx, saved, credentials)
    note = f"Сейчас: {saved}\n\n" if saved else ""
    return await ask(ctx, "video_cloud", note + ASK, adm("video_archive"))


@on_input("video_cloud")
async def on_folder(message: Message, ctx: Ctx, _payload: dict[str, Any]) -> None:
    folder = folder_path(message.text or "")
    screen = _start(ctx, folder, await _credentials(ctx))
    await ctx.uow.settings.set(FOLDER_KEY, folder)
    await finish_input(ctx)
    await ctx.uow.flush()
    await show(message, screen, ctx)
