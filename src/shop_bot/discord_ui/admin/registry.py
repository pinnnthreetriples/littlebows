"""The sections of the panel: `@asection("users")` answers the buttons `a:users:…`.

A handler takes what the Telegram section handlers take (their context and the button's
`AdmCb`) and may return any `Reply`: a Telegram section is registered as it is, a Discord one
is written beside it. A section nobody registered answers "soon"."""

from collections.abc import Awaitable, Callable

from shop_bot.discord_ui.reply import Reply
from shop_bot.handlers.context import Ctx as TgCtx
from shop_bot.keyboards.callbacks import AdmCb

SectionHandler = Callable[[TgCtx, AdmCb], Awaitable[Reply]]
ASECTIONS: dict[str, SectionHandler] = {}


def asection(*names: str) -> Callable[[SectionHandler], SectionHandler]:
    def register(func: SectionHandler) -> SectionHandler:
        for name in names:
            ASECTIONS[name] = func
        return func

    return register
