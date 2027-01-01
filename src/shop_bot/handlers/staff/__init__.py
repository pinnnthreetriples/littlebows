"""Employee self-view cabinet (/staff), isolated from both admin panel and user shop screens."""

from aiogram import Router

from shop_bot.handlers.staff import panel


def register(root: Router) -> None:
    panel.register(root)
