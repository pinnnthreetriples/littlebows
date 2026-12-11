"""What the site shows in place of a video only Telegram plays (a protected one): the owner's
screen `web_video` — where the video is, the button that opens the bot there and the button
that writes to the manager when the bot does not open."""

from aiogram.types import InlineKeyboardMarkup, MessageEntity

from shop_bot.keyboards.builder import BtnSpec, to_markup
from shop_bot.repos.uow import Uow
from shop_bot.services.i18n import BASE, mark, t, using
from shop_bot.services.screens import compose
from shop_bot.services.seed_web import VIDEO_KEY

OPEN_TELEGRAM = mark("📲 Открыть в Telegram")
Way = tuple[str, list[MessageEntity], InlineKeyboardMarkup | None]


async def way(uow: Uow, user_id: int, link: str) -> Way | None:
    """The screen's text, its formatting and buttons for `user_id`, the first button opening
    `link`; None while the screen is missing."""
    if await uow.screens.get(VIDEO_KEY) is None:
        return None
    user = await uow.users.get(user_id)
    with using(user.lang if user is not None and user.lang else BASE):
        button = BtnSpec(t(OPEN_TELEGRAM), url=link, style="success")
        shown = await compose(uow, VIDEO_KEY, slots={"web_video_open": [[button]]}, no_media=True)
    return shown.text, shown.entities, to_markup(shown.rows)
