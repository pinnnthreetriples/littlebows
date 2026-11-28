"""Discord views. Importing the package registers every view module in it."""

from shop_bot.discord_ui.admin import forms, sections, view
from shop_bot.discord_ui.views import core
from shop_bot.discord_ui.views.registry import DMODALS, DVIEWS, dmodal, dview

__all__ = ["DMODALS", "DVIEWS", "core", "dmodal", "dview", "forms", "sections", "view"]
