"""«💾 Резервная копия» in Discord: the archive of the database and the pictures, sent to the
admin as a file when Discord takes it (up to 10 MB), else left to Telegram."""

from shop_bot.discord_ui.admin.registry import asection
from shop_bot.discord_ui.admin.runtime import telegram_bot
from shop_bot.discord_ui.reply import Attachment, Download, Reply
from shop_bot.handlers.admin.common import SECTIONS
from shop_bot.handlers.context import Ctx as TgCtx
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.repos.uow import Uow
from shop_bot.services.backup import build_archive
from shop_bot.services.errors import Notice as ServiceNotice

MAX_BYTES = 10 * 1024 * 1024  # what a Discord message carries


def _download(tg: TgCtx) -> Download:
    """The archive is built after the click is acknowledged and in a session of its own: the
    view's one is closed by then."""
    maker, bot, config = tg.maker, telegram_bot(), tg.config
    if not config.database_url.startswith("sqlite"):
        raise ServiceNotice("Копия поддерживается только для SQLite.")
    if maker is None or bot is None:
        raise ServiceNotice("Копию делает Telegram-бот: доступно в Telegram.")
    stamp = tg.now().strftime("%Y-%m-%d_%H-%M")

    async def make() -> Attachment | str:
        async with maker() as session:
            data, saved, total = await build_archive(bot, Uow(session), config.database_url)
        if len(data) > MAX_BYTES:
            size = len(data) / 1024 / 1024
            return f"Архив весит {size:.1f} МБ, а Discord принимает до 10 МБ: доступно в Telegram."
        caption = f"Резервная копия {stamp}. Картинок: {saved} из {total}."
        return Attachment(f"shop-bot_{stamp}.zip", data, caption)

    return Download(make)


@asection("backup")
async def backup(tg: TgCtx, data: AdmCb) -> Reply:
    if data.action == "make":
        return _download(tg)
    return await SECTIONS["backup"](tg, data)
