"""What a Discord user sees: the DB screens of the Telegram bot, chosen by a pressed button.

No Discord types here, so everything is testable with a plain Uow."""

from shop_bot.config import Settings
from shop_bot.db.models.discord import DiscordUser
from shop_bot.discord_ui.ctx import Ctx
from shop_bot.discord_ui.reply import GONE, SOON, Download, ModalInput, ModalSpec, Notice, Reply
from shop_bot.discord_ui.views import DMODALS, DVIEWS
from shop_bot.discord_ui.views.core import LANGUAGE, MAIN, language_screen
from shop_bot.repos.uow import Uow
from shop_bot.services import admins
from shop_bot.services.i18n import LANGS, guess, t, using
from shop_bot.services.render import Rendered
from shop_bot.services.screens import compose

__all__ = [
    "GONE",
    "LANGUAGE",
    "MAIN",
    "SOON",
    "Download",
    "ModalInput",
    "ModalSpec",
    "Notice",
    "Reply",
    "lang_of",
    "modal_for",
    "refusal",
    "screen_for",
    "start_screen",
]

Action = tuple[str, str, int]
ADMIN_KIND = "adm"  # `parse_custom_id` kind of an admin panel button
ADMIN_VIEW = "adm"  # the `@dview` that answers all of them (discord_ui/admin)


def lang_of(user: DiscordUser) -> str:
    """The language chosen in the bot, else the one of the Discord client."""
    return user.lang or guess(user.locale)


def _ctx(uow: Uow, user: DiscordUser, arg: int, config: Settings | None) -> Ctx:
    return Ctx(uow, user, arg, lang_of(user), user.locale, config)


async def _open(uow: Uow, action: Action, user: DiscordUser, config: Settings | None) -> Reply:
    """A nav key or a sys name: the registered view, else (for nav) the DB screen."""
    kind, name, arg = action
    ctx = _ctx(uow, user, arg, config)
    if kind == ADMIN_KIND:  # the panel's own buttons: the view is told the whole id
        ctx.payload, name = name, ADMIN_VIEW
    with using(ctx.lang):
        handler = DVIEWS.get(name)
        if handler is not None:
            return await handler(ctx)
        if kind != "nav":
            return Notice(t(SOON))
        if await uow.screens.get(name) is None:
            return Notice(t(GONE))
        return await compose(uow, name)  # nothing is hidden: Discord has no reply keyboard


async def _pick_lang(
    uow: Uow, user: DiscordUser, name: str, arg: int, config: Settings | None
) -> Reply:
    """`name` is a language code, or "code|kind|name" when a screen waits for the choice."""
    code, _, then = name.partition("|")
    if code not in LANGS:
        with using(lang_of(user)):
            return Notice(t(GONE))
    await uow.discord_users.set_lang(user.id, code)
    user.lang = code
    kind, _, target = then.partition("|")
    if kind in ("nav", "sys") and target:
        return await _open(uow, (kind, target, arg), user, config)
    return await _open(uow, ("nav", MAIN, 0), user, config)


async def screen_for(
    uow: Uow, action: Action, user: DiscordUser, config: Settings | None = None
) -> Reply:
    """The answer to a pressed button: `action` is what `parse_custom_id` returned.
    compose() already applies the owner's button looks. A user who has not chosen a language
    picks one first, and the screen he asked for opens after the pick."""
    kind, name, arg = action
    if kind == "lang":
        return await _pick_lang(uow, user, name, arg, config)
    if user.lang is None and name != LANGUAGE and kind != ADMIN_KIND:
        with using(lang_of(user)):
            return await language_screen(uow, action)
    return await _open(uow, action, user, config)


async def modal_for(
    uow: Uow,
    user: DiscordUser,
    name: str,
    arg: int,
    values: dict[str, str],
    config: Settings | None = None,
) -> Reply:
    """The answer to a submitted modal."""
    ctx = _ctx(uow, user, arg, config)
    with using(ctx.lang):
        handler = DMODALS.get(name)
        return await handler(ctx, values) if handler else Notice(t(GONE))


async def start_screen(uow: Uow, user: DiscordUser, config: Settings | None = None) -> Rendered:
    """/start: a user who has not chosen a language yet picks one first. The main menu is the
    registered view (an admin gets the panel's button on it)."""
    with using(lang_of(user)):
        if user.lang is None:
            return await language_screen(uow)
        menu = await DVIEWS[MAIN](_ctx(uow, user, 0, config))
        return menu if isinstance(menu, Rendered) else await compose(uow, MAIN)


def refusal(user: DiscordUser) -> str:
    with using(lang_of(user)):
        return t(admins.BLOCKED)
