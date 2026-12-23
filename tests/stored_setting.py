"""Puts a value no writer takes today (repos/settings_list.py) straight into the table: an old or
a damaged database may hold one, and the code that reads it must bear it."""

from shop_bot.db.models.content import Setting
from shop_bot.repos.uow import Uow


async def stored(uow: Uow, key: str, value: str) -> None:
    await uow.session.merge(Setting(key=key, value=value))
