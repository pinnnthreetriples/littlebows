"""«/start vid_589»: the link on a video number in the statistics. The admin who taps it gets
that video in the chat. For anyone else this router is skipped, so the payload is handled like
any unknown one (handlers/user/start.py): nothing is revealed."""

from contextlib import suppress

from aiogram import F, Router
from aiogram.exceptions import TelegramAPIError
from aiogram.filters import CommandObject, CommandStart
from aiogram.types import Message

from shop_bot.handlers.context import make_ctx
from shop_bot.handlers.ui import reply_hint
from shop_bot.services.video_peek import link_id_of, peek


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
    with suppress(TelegramAPIError):  # the typed command goes, the video stays
        await message.delete()


def register(router: Router) -> None:
    router.message.register(
        on_video_link,
        CommandStart(deep_link=True),
        video_payload,
        F.from_user,
        F.chat.type == "private",
    )
