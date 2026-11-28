"""Discord views. Importing the package registers every view module in it."""

from shop_bot.discord_ui.admin import (
    backup,
    editor,
    editor_forms,
    forms,
    sections,
    settings,
    tariffs,
    translate,
    video_forms,
    videos,
    view,
)
from shop_bot.discord_ui.views import archive, catalog, core, pay
from shop_bot.discord_ui.views.registry import DMODALS, DVIEWS, dmodal, dview

__all__ = [
    "DMODALS",
    "DVIEWS",
    "archive",
    "backup",
    "catalog",
    "core",
    "dmodal",
    "dview",
    "editor",
    "editor_forms",
    "forms",
    "pay",
    "sections",
    "settings",
    "tariffs",
    "translate",
    "video_forms",
    "videos",
    "view",
]
