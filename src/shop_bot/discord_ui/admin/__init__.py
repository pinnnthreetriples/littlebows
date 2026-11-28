"""The admin panel in Discord: the Telegram panel's sections, answered with buttons and modals.

`view.py` is the one view behind every panel button, `forms.py` the modals that replace the
Telegram text inputs, `sections.py` the sections of the panel (the Telegram ones where they
fit, Discord lists where they do not). Everything is gated by `gate.py`."""

# The views package registers this one (views/__init__.py) and the modules here register into
# it: loading it first, whichever of the two is imported first, keeps that circle in one order.
from shop_bot.discord_ui import views  # noqa: E402

__all__ = ["views"]
