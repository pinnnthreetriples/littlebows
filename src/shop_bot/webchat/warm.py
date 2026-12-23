"""The emoji of the bot's screens and buttons drawn ahead, a while after the start: the first
visitor finds them kept (emoji.py) instead of waiting for Telegram and the drawing.

One emoji at a time, with a pause between them, in the background: the start never waits for it,
and the drawing runs in a process of its own (render.py). An emoji Telegram has no animation of
is skipped; what fails is only logged. The files an older drawing kept are removed first
(forget_old)."""

import asyncio
import logging
import re
from collections.abc import Awaitable, Callable
from functools import partial
from pathlib import Path

from aiogram.exceptions import TelegramAPIError
from aiohttp import ClientError
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.content import Screen
from shop_bot.repos.uow import Uow
from shop_bot.services.i18n import label_text
from shop_bot.webchat import emoji
from shop_bot.webchat.animated import SELECTOR, Animated, name_of
from shop_bot.webchat.files import Missing
from shop_bot.webchat.store import ChatStore

logger = logging.getLogger(__name__)

START_SECONDS = 30  # the bot starts first
PAUSE_SECONDS = 1.0  # between two emoji: the visitors' own come first
LONGEST = 10  # code points in an emoji's key (animated.KEY)
# Where an emoji may be: a run of what is no letter, digit or common punctuation (all below
# U+203C), the joiner of 👨‍💻 and a keycap (1️⃣) included.
RUN = re.compile(r"(?:[#*0-9]\ufe0f?\u20e3|\u200d|[^\x00-\u203b])+")


def texts(screen: Screen) -> list[str]:
    """Every text the screen shows, in every language: its own and its buttons'."""
    found = [screen.text, *(str(t.get("text") or "") for t in screen.texts.values())]
    for button in screen.buttons:
        found += [button.text, *(label_text(entry) for entry in button.texts.values())]
    return found


def custom_ids(screen: Screen) -> set[str]:
    """The custom emoji of the screen's texts and its buttons' icons."""
    entities = [*screen.entities]
    for translated in screen.texts.values():
        entities += translated.get("entities") or []
    found = {str(e.get("custom_emoji_id")) for e in entities if e.get("type") == "custom_emoji"}
    return found | {b.icon_emoji_id for b in screen.buttons if b.icon_emoji_id}


def emoji_keys(text: str, known: set[str]) -> list[str]:
    """The keys of `known` (animated.py) found in `text`, the longest first where they overlap."""
    found = []
    for run in RUN.findall(text):
        points = [f"{ord(char):x}" for char in run if char != SELECTOR]
        start = 0
        while start < len(points):
            for end in range(min(len(points), start + LONGEST), start, -1):
                if "-".join(points[start:end]) in known:
                    found.append("-".join(points[start:end]))
                    start = end
                    break
            else:
                start += 1
    return found


async def _screens(maker: async_sessionmaker) -> list[Screen]:
    async with maker() as session:
        return list(await Uow(session).screens.all())


def wanted(screens: list[Screen], known: set[str]) -> tuple[list[str], list[str]]:
    """(animated keys, custom emoji ids) of the bot's screens, each once, in screen order."""
    keys = [key for s in screens for text in texts(s) for key in emoji_keys(text, known)]
    ids = [i for s in screens for i in sorted(custom_ids(s)) if emoji.valid(i)]
    return list(dict.fromkeys(keys)), list(dict.fromkeys(ids))


async def _draw(asks: list[tuple[str, Callable[[], Awaitable[Path]]]]) -> int:
    """Draws what is not kept yet, one at a time; how many were drawn. One that fails stops no
    other."""
    drawn = 0
    for name, ask in asks:
        try:
            if emoji.kept(name) is not None:
                continue
            await ask()
            drawn += 1
        except Missing as error:  # most often Telegram has no animation of it
            logger.debug("Web chat emoji %s skipped: %s", name, error)
        # Telegram is down or slow: nothing to report
        except (TelegramAPIError, ClientError, TimeoutError) as error:
            logger.info("Web chat emoji %s not drawn ahead: %s", name, error)
        except Exception:  # a bug: reported (sentry.py throttles a run of the same one)
            logger.exception("Web chat emoji %s not drawn ahead", name)
        await asyncio.sleep(PAUSE_SECONDS)
    return drawn


async def warm(maker: async_sessionmaker, animated: Animated, store: ChatStore) -> None:
    """The screens' custom emoji are noted as the bot's own (store.py), so a page may ask for
    them even before a screen shows them, then drawn with the screens' ordinary emoji."""
    await asyncio.sleep(START_SECONDS)
    try:
        screens = await _screens(maker)
        await store.note_emoji(wanted(screens, set())[1])
        await asyncio.to_thread(emoji.forget_old)
        keys, ids = wanted(screens, set(await animated.keys()))
        asks: list[tuple[str, Callable[[], Awaitable[Path]]]] = [
            *((name_of(k), partial(animated.path, k)) for k in keys),
            *((i, partial(animated.emoji.path, i)) for i in ids),
        ]
        drawn = await _draw(asks)
        logger.info("Web chat emoji drawn ahead: %d new of %d", drawn, len(asks))
    except Exception as error:  # a background nicety: whatever fails, the bot goes on
        logger.exception("Web chat emoji not drawn ahead: %s", error)
