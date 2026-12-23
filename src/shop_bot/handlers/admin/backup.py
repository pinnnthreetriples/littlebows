from aiogram.types import BufferedInputFile

from shop_bot.handlers.admin.common import adm, panel, section
from shop_bot.handlers.context import Ctx
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.services import admin_journal
from shop_bot.services.backup import build_archive
from shop_bot.services.errors import Notice
from shop_bot.services.render import Rendered

MB = 1024 * 1024
MAX_UPLOAD = 50 * MB
HELP = (
    "Резервная копия — это архив с базой и всеми картинками, GIF и видео экранов. "
    "Бот сам её не присылает: сделайте её здесь, когда нужно.\n\n"
    "Как восстановить бота на новом токене: положите архив на сервер, укажите новый "
    "BOT_TOKEN в .env и выполните\n"
    "docker compose run --rm bot python -m shop_bot.restore /data/backup.zip"
)


async def send_backup(ctx: Ctx, chat_id: int) -> int:
    if not ctx.config.database_url.startswith("sqlite"):
        raise Notice("Копия поддерживается только для SQLite.")
    data, saved, total = await build_archive(ctx.bot, ctx.uow, ctx.config.database_url)
    if len(data) > MAX_UPLOAD:
        raise Notice(
            f"Архив весит {len(data) // MB} МБ, а бот отправляет файлы до 50 МБ. "
            "Уберите тяжёлые GIF и видео с экранов и повторите."
        )
    stamp = ctx.now().strftime("%Y-%m-%d_%H-%M")
    await ctx.bot.send_document(
        chat_id,
        BufferedInputFile(data, filename=f"shop-bot_{stamp}.zip"),
        caption=f"Резервная копия {stamp}. Файлов: {saved} из {total}.",
    )
    return saved


@section("backup")
async def backup_section(ctx: Ctx, data: AdmCb) -> Rendered:
    rows = [
        [cb("📦 Сделать копию сейчас", adm("backup", "make"), "success")],
        [cb("⬅️ К настройкам", adm("settings"))],
    ]
    if data.action == "make":
        await send_backup(ctx, ctx.user_id)
        admin_journal.note(ctx.uow, ctx.user_id, "backup", "")
        done = panel("Готово, архив выше.\n\n" + HELP, rows)
        done.fresh = True  # below the archive file, which stays in the chat
        return done
    return panel(HELP, rows)
