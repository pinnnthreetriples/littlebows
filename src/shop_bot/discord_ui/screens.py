"""What a Discord user sees: the DB screens of the Telegram bot, chosen by a pressed button.

No Discord types here, so everything is testable with a plain Uow."""

from dataclasses import dataclass

from shop_bot.db.models.discord import DiscordUser
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import LangCb
from shop_bot.repos.uow import Uow
from shop_bot.services import admins
from shop_bot.services.i18n import LANGS, current, guess, mark, t, using
from shop_bot.services.render import Rendered
from shop_bot.services.screens import compose

MAIN = "main"
LANGUAGE = "language"
SOON = mark("Этот раздел скоро появится в Discord.")
GONE = mark("Этот раздел недоступен.")


@dataclass(frozen=True)
class Notice:
    """A short private answer instead of a screen."""

    text: str


Reply = Rendered | Notice


def lang_of(user: DiscordUser) -> str:
    """The language chosen in the bot, else the one of the Discord client."""
    return user.lang or guess(user.locale)


async def _language(uow: Uow) -> Rendered:
    flags = [
        cb(name, LangCb(code=code).pack(), "success" if code == current() else None)
        for code, name in LANGS.items()
    ]
    rows = [flags[i : i + 2] for i in range(0, len(flags), 2)]
    return await compose(uow, LANGUAGE, slots={"langs": rows})


async def _nav(uow: Uow, key: str) -> Reply:
    if key == LANGUAGE:
        return await _language(uow)
    if key == MAIN or await uow.screens.get(key) is not None:
        return await compose(uow, key)  # nothing is hidden: Discord has no reply keyboard
    return Notice(t(GONE))


async def _pick_lang(uow: Uow, user: DiscordUser, code: str) -> Reply:
    if code not in LANGS:
        with using(lang_of(user)):
            return Notice(t(GONE))
    await uow.discord_users.set_lang(user.id, code)
    user.lang = code
    with using(code):
        return await compose(uow, MAIN)


async def screen_for(uow: Uow, action: tuple[str, str, int], user: DiscordUser) -> Reply:
    """The answer to a pressed button: `action` is what `parse_custom_id` returned.
    compose() already applies the owner's button looks."""
    kind, name, _arg = action
    if kind == "lang":
        return await _pick_lang(uow, user, name)
    with using(lang_of(user)):
        return await _nav(uow, name) if kind == "nav" else Notice(t(SOON))


async def start_screen(uow: Uow, user: DiscordUser) -> Rendered:
    """/start: a user who has not chosen a language yet picks one first."""
    with using(lang_of(user)):
        return await (_language(uow) if user.lang is None else compose(uow, MAIN))


def refusal(user: DiscordUser) -> str:
    with using(lang_of(user)):
        return t(admins.BLOCKED)
