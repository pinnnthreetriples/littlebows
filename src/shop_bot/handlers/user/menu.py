"""The main menu: the reply keyboard under the chat, built from the buttons of the «main» screen.

A key sends its own label as a message, so the label is matched back to the button here (in any
language: a keyboard stays on screen in the language it was shown in) and its action is run."""

from aiogram import F, Router
from aiogram.types import Message, ReplyKeyboardMarkup

from shop_bot.handlers.admin.common import finish_input
from shop_bot.handlers.context import Ctx, make_ctx, run, view
from shop_bot.handlers.user.start import ADMIN_BUTTON
from shop_bot.keyboards.builder import LEADING_EMOJI, main_keyboard
from shop_bot.repos.uow import Uow
from shop_bot.services.render import Rendered, build_rows
from shop_bot.services.screens import compose

MAIN = "main"


def _opens_screen(button: object) -> bool:
    return getattr(button, "action", "").partition(":")[0] in ("sys", "screen")


def _labels(button: object) -> set[str]:
    """What a tap on the button's key sends: its label in every language, with or without the
    leading emoji (a key with a premium icon is shown, and sent, without it)."""
    texts = getattr(button, "texts", None) or {}
    found = {getattr(button, "text", "")}
    found |= {v["text"] if isinstance(v, dict) else v for v in texts.values()}
    return found | {LEADING_EMOJI.sub("", label) for label in found}


async def menu_keyboard(ctx: Ctx) -> ReplyKeyboardMarkup:
    """The keys under the chat: one for every button of «main» that opens a screen."""
    screen = await ctx.uow.screens.get(MAIN)
    buttons = screen.buttons if screen is not None else []
    keys = build_rows([b for b in buttons if _opens_screen(b)], 0, {})
    return main_keyboard(keys, ADMIN_BUTTON if ctx.is_admin else None)


@view(MAIN)
async def main_view(ctx: Ctx) -> Rendered:
    await ctx.state.set_state(None)  # the menu leaves whatever the user was in the middle of
    screen = await ctx.uow.screens.get(MAIN)
    buttons = screen.buttons if screen is not None else []
    # The buttons are the keyboard, not inline ones: hide them from the message itself.
    rendered = await compose(
        ctx.uow, MAIN, admin=ctx.edit_mode, hide=frozenset(b.action for b in buttons)
    )
    rendered.reply_keyboard = await menu_keyboard(ctx)
    return rendered


async def _tapped(message: Message, uow: Uow) -> dict[str, str] | bool:
    """The action of the main button whose key sent this text; False for any other text.
    Only buttons that open a screen have a key (a link cannot be opened from a keyboard)."""
    text = (message.text or "").strip()
    screen = await uow.screens.get(MAIN)
    for button in screen.buttons if screen is not None else []:
        if button.visible and _opens_screen(button) and text in _labels(button):
            return {"action": button.action}
    return False


async def on_menu(message: Message, action: str, **data: object) -> None:
    ctx = make_ctx(message, data)
    await finish_input(ctx)
    await run(message, ctx, action.partition(":")[2], fresh=True)


def register(router: Router) -> None:
    router.message.register(on_menu, F.text, _tapped)
