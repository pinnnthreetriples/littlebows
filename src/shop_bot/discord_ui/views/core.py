"""The views that only navigate: the main menu, the language picker, retired buttons."""

from shop_bot.discord_ui.admin.button import with_admin_button
from shop_bot.discord_ui.ctx import Ctx
from shop_bot.discord_ui.reply import GONE, Notice, Reply
from shop_bot.discord_ui.views.registry import dview
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import LangCb
from shop_bot.repos.uow import Uow
from shop_bot.services.i18n import LANGS, current, t
from shop_bot.services.render import Rendered
from shop_bot.services.screens import compose

MAIN = "main"
LANGUAGE = "language"
# Buttons under old support messages: the conversation is gone, the manager's link is not.
RETIRED_SUPPORT = (
    "support_write",
    "support_confirm",
    "support_stay",
    "support_history",
    "support_older",
    "support_entry",
    "support_text",
    "support_file",
)


def pending_pack(code: str, kind: str, name: str, arg: int) -> str:
    """A language button that also remembers the screen the user wanted: lp:de:sys:buy:3."""
    return f"lp:{code}:{kind}:{name}:{arg}"


async def language_screen(uow: Uow, pending: tuple[str, str, int] | None = None) -> Rendered:
    """The language picker; with `pending` = (kind, name, arg) that screen opens after a pick."""
    flags = []
    for code, name in LANGS.items():
        data = pending_pack(code, *pending) if pending else LangCb(code=code).pack()
        flags.append(cb(name, data, "success" if code == current() else None))
    rows = [flags[i : i + 2] for i in range(0, len(flags), 2)]
    return await compose(uow, LANGUAGE, slots={"langs": rows})


@dview(MAIN)
async def main_view(ctx: Ctx) -> Reply:
    return await with_admin_button(ctx, await compose(ctx.uow, MAIN))


@dview(LANGUAGE)
async def language_view(ctx: Ctx) -> Reply:
    return await language_screen(ctx.uow)


@dview(*RETIRED_SUPPORT)
async def retired_support(ctx: Ctx) -> Reply:
    if await ctx.uow.screens.get("support") is None:
        return Notice(t(GONE))
    return await compose(ctx.uow, "support")
