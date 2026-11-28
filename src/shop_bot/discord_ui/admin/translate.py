"""«🌐 Перевести всё заново» in Discord: the same background run as in Telegram, the report
comes as a direct message."""

import logging

from aiogram import Bot

from shop_bot.config import Settings
from shop_bot.discord_ui.admin.registry import asection
from shop_bot.discord_ui.reply import Reply
from shop_bot.handlers.admin.common import SECTIONS, adm, panel
from shop_bot.handlers.admin.translations import _running
from shop_bot.handlers.context import Ctx as TgCtx
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.services import messenger
from shop_bot.services.auto_translate import retranslate_all
from shop_bot.services.errors import Notice as ServiceNotice
from shop_bot.services.translate import spawn

log = logging.getLogger(__name__)


async def _job(bot: Bot, user_id: int, maker, config: Settings) -> None:
    try:
        report = await retranslate_all(maker, config)
        text = report.text()
    finally:
        _running.clear()
    await messenger.send_text(bot, user_id, text)


@asection("translate")
async def translate(tg: TgCtx, data: AdmCb) -> Reply:
    if data.action != "run":
        return await SECTIONS["translate"](tg, data)
    if not tg.config.auto_translate or tg.maker is None:
        raise ServiceNotice("Автоперевод выключен (AUTO_TRANSLATE=0 в .env).")
    if _running:
        raise ServiceNotice("Переводы уже обновляются, подождите отчёта.")
    _running.append(True)
    spawn(_job(tg.bot, tg.user_id, tg.maker, tg.config))
    text = "🌐 Переводы обновляются… Можно пользоваться ботом: пришлю отчёт, когда закончу."
    return panel(text, [[cb("⬅️ К экранам", adm("screens"))]])
