"""«🌐 Перевести всё заново»: every Russian text of the shop translated again in the background."""

from typing import Any

from aiogram import Bot

from shop_bot.config import Settings
from shop_bot.handlers.admin.common import adm, panel, section
from shop_bot.handlers.context import Ctx
from shop_bot.handlers.ui import send
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.services.auto_translate import retranslate_all
from shop_bot.services.errors import Notice
from shop_bot.services.render import Rendered
from shop_bot.services.translate import spawn

ASK = (
    "🌐 Перевести всё заново?\n\n"
    "Бот переведёт на все языки каждый русский текст и надпись кнопки магазина. "
    "Ваши собственные переводы, вписанные при правке на другом языке, остаются, если русский "
    "текст с тех пор не менялся. Остальные, в том числе готовые из комплекта, заменятся "
    "машинным переводом.\n\n"
    "Это займёт несколько минут. Когда закончу, пришлю отчёт. Бесплатный лимит MyMemory — "
    "5 000 символов в сутки (50 000, если задан MYMEMORY_EMAIL); если он кончится, "
    "остальное можно доделать завтра."
)
_running: list[bool] = []  # one run at a time


async def _job(bot: Bot, chat_id: int, maker: Any, config: Settings) -> None:
    try:
        report = await retranslate_all(maker, config)
        text = report.text()
    finally:
        _running.clear()
    await send(bot, chat_id, panel(text, [[cb("⬅️ К экранам", adm("screens"))]]))


@section("translate")
async def translate_section(ctx: Ctx, data: AdmCb) -> Rendered:
    if not ctx.config.auto_translate or ctx.maker is None:
        raise Notice("Автоперевод выключен (AUTO_TRANSLATE=0 в .env).")
    if data.action != "run":
        rows = [
            [cb("✅ Перевести", adm("translate", "run"), "success")],
            [cb("⬅️ К экранам", adm("screens"))],
        ]
        return panel(ASK, rows)
    if _running:
        raise Notice("Переводы уже обновляются, подождите отчёта.")
    _running.append(True)
    spawn(_job(ctx.bot, ctx.user_id, ctx.maker, ctx.config))
    return panel(
        "🌐 Переводы обновляются… Можно пользоваться ботом: пришлю отчёт, когда закончу.",
        [[cb("⬅️ К экранам", adm("screens"))]],
    )
