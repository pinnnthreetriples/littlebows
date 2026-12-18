"""«/start vid_589»: the link on a video number in the statistics. The admin who taps it gets
that video in the chat, and under it what became of its blurred piece for the game
(services/games/peek.py) with the button that takes the piece away or gives it back. For anyone
else this router is skipped, so the payload is handled like any unknown one
(handlers/user/start.py): nothing is revealed."""

from contextlib import suppress

from aiogram import F, Router
from aiogram.exceptions import TelegramAPIError
from aiogram.filters import CommandObject, CommandStart
from aiogram.types import Message

from shop_bot.handlers.admin.common import adm, panel, section
from shop_bot.handlers.context import Ctx, make_ctx
from shop_bot.handlers.ui import reply_hint, show
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.services.channel_posts import parse_post
from shop_bot.services.games import peek as pieces
from shop_bot.services.render import Rendered, Rows
from shop_bot.services.video_peek import caption_of, link_id_of, peek

SECTION = "vpeek"
OFF, ON = "off", "on"
STATES = {
    "ready": "готов, игра его показывает (когда «🎞 Предпоказ видео» включён)",
    "big": "нет: видео слишком большое",
    "none": "нет: в посте нет видео",
    "failed": "пока нет: бот попробует снова",
    "off": "убран — бот его больше не сделает",
}


async def piece_panel(ctx: Ctx, link_id: int) -> Rendered:
    row = await ctx.uow.peeks.get(link_id)
    state = STATES.get(row.state, row.state) if row else "ещё не сделан"
    off = row is not None and row.state == "off"
    rows: Rows = [
        [
            cb(
                "↩️ Вернуть кусочек" if off else "🚫 Убрать кусочек",
                adm(SECTION, ON if off else OFF, link_id),
            )
        ]
    ]
    return panel(f"{caption_of(link_id)}\n🎞 Размытый кусочек для игры: {state}", rows)


@section(SECTION)
async def piece_section(ctx: Ctx, data: AdmCb) -> Rendered:
    if data.action == OFF:
        await pieces.take_away(ctx.uow, data.item_id, ctx.config.peeks_dir)
    elif data.action == ON:
        await pieces.give_back(ctx.uow, data.item_id)
    return await piece_panel(ctx, data.item_id)


async def video_payload(_message: Message, command: CommandObject) -> dict[str, int] | bool:
    """Passes only a start payload that names a video; every other one goes on to /start."""
    link_id = link_id_of(command.args)
    return {"link_id": link_id} if link_id is not None else False


async def on_video_link(message: Message, link_id: int, **data: object) -> None:
    ctx = make_ctx(message, data)
    link = await ctx.uow.videos.get(link_id)
    if link is None or not await peek(ctx.bot, ctx.user_id, link):
        await reply_hint(message, f"Видео №{link_id} недоступно")
        return
    if not (link.file_id or parse_post(link.url)):  # an external link never gets a piece
        with suppress(TelegramAPIError):  # the typed command goes, the link stays
            await message.delete()
        return
    screen = await piece_panel(ctx, link_id)
    screen.fresh = True  # under the video, not in place of an older screen
    await show(message, screen, ctx)  # the typed command goes


def register(router: Router) -> None:
    router.message.register(
        on_video_link,
        CommandStart(deep_link=True),
        video_payload,
        F.from_user,
        F.chat.type == "private",
    )
