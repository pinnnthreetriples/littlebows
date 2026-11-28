"""The way into the panel from the shop's main menu: Telegram puts «⚙️ Админка» under the chat
for an admin, Discord has no such keyboard, so it is a button of the menu itself."""

from shop_bot.discord_ui.admin.gate import check
from shop_bot.discord_ui.ctx import Ctx
from shop_bot.discord_ui.layout import MAX_ROWS, ROW_WIDTH
from shop_bot.handlers.user.start import ADMIN_BUTTON
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.services.render import Rendered


async def with_admin_button(ctx: Ctx, screen: Rendered) -> Rendered:
    """`screen` (the main menu) with the panel's button when the user is an admin: a row of its
    own, or the end of the last row when the menu already uses all five."""
    if await check(ctx) is None:
        return screen
    button = cb(ADMIN_BUTTON, AdmCb(section="menu").pack(), "primary")
    if len(screen.rows) < MAX_ROWS:
        screen.rows.append([button])
    elif len(screen.rows[-1]) < ROW_WIDTH:
        screen.rows[-1].append(button)
    return screen
