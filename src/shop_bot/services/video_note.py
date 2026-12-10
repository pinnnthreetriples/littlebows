"""What stands under a video the bot sends: «🎬 Ваше видео», and under a bought one the owner's
screen `video_note` — a line that asks to write to the manager and the button that does it."""

from dataclasses import dataclass, field

from aiogram.types import InlineKeyboardMarkup, MessageEntity

from shop_bot.db.models.shop import Order
from shop_bot.keyboards.builder import to_markup
from shop_bot.repos.uow import Uow
from shop_bot.services.i18n import BASE, t, using
from shop_bot.services.screens import compose
from shop_bot.services.seed_video_note import KEY

BOUGHT = "video"  # the source of an order of bought videos (services/videos.py SOURCE)


@dataclass(frozen=True)
class Note:
    caption: str
    entities: list[MessageEntity] = field(default_factory=list)
    markup: InlineKeyboardMarkup | None = None


def is_bought(order: Order | None) -> bool:
    return order is not None and order.source == BOUGHT


async def note(uow: Uow, user_id: int, bought: bool) -> Note:
    """The caption, its formatting and the buttons of a video sent to `user_id`. A won or gifted
    video, and any video while the screen is missing, keeps the plain «🎬 Ваше видео»."""
    if not bought or await uow.screens.get(KEY) is None:
        return Note(t("🎬 Ваше видео"))
    user = await uow.users.get(user_id)
    with using(user.lang if user is not None and user.lang else BASE):
        shown = await compose(uow, KEY, no_media=True)
    return Note(shown.text, shown.entities, to_markup(shown.rows))
