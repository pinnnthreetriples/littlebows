"""The registries: `@dview` for pressed buttons, `@dmodal` for submitted modals."""

from collections.abc import Awaitable, Callable

from shop_bot.discord_ui.ctx import Ctx
from shop_bot.discord_ui.reply import Reply

View = Callable[[Ctx], Awaitable[Reply]]
ModalHandler = Callable[[Ctx, dict[str, str]], Awaitable[Reply]]
DVIEWS: dict[str, View] = {}
DMODALS: dict[str, ModalHandler] = {}


def dview(*names: str) -> Callable[[View], View]:
    """Registers the view for `sys:<name>` buttons and `nav` keys of that name, as the
    Telegram `@view` does."""

    def register(func: View) -> View:
        for name in names:
            DVIEWS[name] = func
        return func

    return register


def dmodal(*names: str) -> Callable[[ModalHandler], ModalHandler]:
    """Registers the handler of the modal whose custom_id is `m:<name>:<arg>`; `values` maps
    each `ModalInput.key` to the text typed."""

    def register(func: ModalHandler) -> ModalHandler:
        for name in names:
            DMODALS[name] = func
        return func

    return register
