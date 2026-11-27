"""A `DScreen` as the discord.py view that carries its buttons.

discord.py keeps every view it sends in an in-memory store and calls the button callbacks of
the stored ones. Here every click is routed by `on_interaction` instead (the buttons are rebuilt
from the database screens, and must keep working after a restart), so the views are only
carriers of components: `View.stop()` marks one as finished, and discord.py (abc.py,
interactions.py: `if view and not view.is_finished() ...: store_view`) then never stores it.
Nothing is leaked per message and no second handler answers the same click."""

import discord

from shop_bot.discord_ui.layout import DButton, DScreen

STYLES = {
    "primary": discord.ButtonStyle.primary,
    "secondary": discord.ButtonStyle.secondary,
    "success": discord.ButtonStyle.success,
    "danger": discord.ButtonStyle.danger,
}


def _button(button: DButton, row: int) -> discord.ui.Button:
    if button.url:
        return discord.ui.Button(
            style=discord.ButtonStyle.link,
            label=button.label,
            url=button.url,
            emoji=button.emoji,
            row=row,
        )
    return discord.ui.Button(
        style=STYLES.get(button.style, discord.ButtonStyle.secondary),
        label=button.label,
        custom_id=button.custom_id,
        emoji=button.emoji,
        row=row,
    )


def to_view(screen: DScreen) -> discord.ui.View:
    """Call from a running event loop: View needs one."""
    view = discord.ui.View(timeout=None)
    for index, row in enumerate(screen.rows):
        for button in row:
            view.add_item(_button(button, index))
    view.stop()  # a carrier only: see the module docstring
    return view
