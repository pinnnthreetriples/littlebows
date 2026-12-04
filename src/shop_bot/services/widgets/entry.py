"""Who gets the card, and how it reaches the chat (spec, section 9, points 1 and 5).

The card is sent only to people the settings let in; everyone else (and everybody when the card
cannot be sent) keeps the ordinary screen. A card is never sent twice for one tap: when Telegram's
answer to `sendWidget` is lost, the card is marked «uncertain» and the ordinary screen is shown."""

import hashlib
import logging

from aiogram import Bot
from aiogram.exceptions import TelegramAPIError, TelegramNetworkError, TelegramServerError
from aiogram.types import InlineKeyboardMarkup

from shop_bot.config import Settings
from shop_bot.keyboards.builder import to_markup
from shop_bot.repos.uow import Uow
from shop_bot.services.i18n import current
from shop_bot.services.live_screen import SCREEN_UOW, SLOTS, take_over
from shop_bot.services.render import EMPTY_TEXT, Rendered
from shop_bot.services.screens import compose
from shop_bot.services.widgets.api import SendWidget
from shop_bot.services.widgets.protocol import answer
from shop_bot.services.widgets.render import VERSION, fits, page
from shop_bot.services.widgets.state import build, frame

logger = logging.getLogger(__name__)
WIDGET_TAG = "widget"  # what the chat's current screen is while it is a card
SCREEN = "video_widget"


def pilot_ids(raw: str) -> set[int]:
    """The ids typed in the settings, separated by commas; anything else is ignored."""
    return {int(part) for part in raw.replace(" ", "").split(",") if part.lstrip("-").isdigit()}


def in_rollout(user_id: int, percent: int) -> bool:
    """A fixed share of all users, the same ones every time (a hash of the id, not luck)."""
    digest = hashlib.sha256(f"video-widget:{user_id}".encode()).digest()
    return int.from_bytes(digest[:4], "big") % 100 < percent


async def allowed(uow: Uow, user_id: int) -> bool:
    """Whether this user gets the card: the switch is on, they chose no «Обычный экран», and they
    are in the pilot list or in the share of users the owner opened it for."""
    settings = uow.settings
    if not await settings.get_bool("video_widgets_enabled"):
        return False
    user = await uow.users.get(user_id)
    if user is not None and user.video_ui == "classic":
        return False
    if user_id in pilot_ids(await settings.get("video_widgets_pilot_ids")):
        return True
    return in_rollout(user_id, await settings.get_int("video_widgets_rollout_percent"))


async def leave(chat_id: int) -> bool:
    """Called when another screen takes the chat over: True when the chat's screen was a card.
    A card cannot be edited into another screen, so it is closed (in the request's own
    transaction) and the caller sends the next screen as a new message."""
    if await SLOTS.tag(chat_id) != WIDGET_TAG:
        return False
    active = SCREEN_UOW.get()
    if active is not None:
        await active[0].widgets.close_open(chat_id)  # a private chat: its id is the user's
    return True


async def _markup(uow: Uow) -> tuple[str | None, InlineKeyboardMarkup | None]:
    """The caption and the buttons under the card: the owner's screen «video_widget»."""
    if await uow.screens.get(SCREEN) is None:
        return None, None
    screen: Rendered = await compose(uow, SCREEN)
    return (None if screen.text == EMPTY_TEXT else screen.text), to_markup(screen.rows)


async def open_card(
    bot: Bot, uow: Uow, config: Settings, stars_bot: Bot | None, user_id: int, chat_id: int
) -> bool:
    """Sends the card; False when it could not be (the caller shows the ordinary screen)."""
    html = page(current())
    if not fits(html):
        logger.error("The video widget is too big to send (%s bytes)", len(html.encode()))
        return False
    count = (await frame(uow, user_id)).default()
    card = await uow.widgets.create(user_id, chat_id, current(), VERSION, count)
    await (
        uow.commit()
    )  # the card is kept before Telegram is asked: nothing is held while it answers
    state = await build(uow, config, stars_bot, card)
    caption, markup = await _markup(uow)
    widget = SendWidget(
        chat_id=chat_id,
        html=html,
        chat_data=answer(state),
        caption=caption,
        allow_queries=True,
        reply_markup=markup,
    )
    try:
        message = await bot(widget)
    except (TelegramNetworkError, TelegramServerError) as error:
        logger.warning("sendWidget: outcome unknown, not sent again: %s", error)
        await uow.widgets.settle(card.id, "uncertain")
        await uow.commit()
        return False
    except TelegramAPIError as error:
        logger.warning("sendWidget refused: %s", error)
        await uow.widgets.forget(card.id)
        await uow.commit()
        return False
    await uow.widgets.activate(card.id, message.message_id)
    await uow.commit()
    await take_over(bot, chat_id, message.message_id, WIDGET_TAG)
    return True
