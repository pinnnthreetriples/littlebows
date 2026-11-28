from datetime import UTC, datetime

from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.discord import DiscordUser
from shop_bot.db.models.shop import User


class DiscordUserRepo:
    """The Discord profile of a shop user. The shop user itself is the `users` row (platform
    «dc», the same id), which every order, invoice and game refers to; its `lang` and `banned`
    are the truth, the copies here are kept in step."""

    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def get(self, user_id: int) -> DiscordUser | None:
        return await self.session.get(DiscordUser, user_id)

    async def _shop_user(self, user_id: int, username: str | None, name: str) -> User:
        """The `users` row of a Discord user, created on the first sight."""
        row = await self.session.get(User, user_id)
        if row is None:
            row = User(id=user_id, username=username, first_name=name, platform="dc")
            self.session.add(row)
            await self.session.flush()
        else:
            row.username = username
            row.first_name = name
            row.blocked = False  # writing to the bot proves the DMs are open again
        return row

    async def touch(
        self, user_id: int, username: str | None, display_name: str, locale: str | None
    ) -> tuple[DiscordUser, bool]:
        """Remembers who wrote and when; the second item is True for a user seen first."""
        now = datetime.now(UTC).replace(tzinfo=None)
        shop_user = await self._shop_user(user_id, username, display_name)
        user = await self.session.get(DiscordUser, user_id)
        created = user is None
        if user is None:
            user = DiscordUser(id=user_id, lang=shop_user.lang)
            self.session.add(user)
        user.username = username
        user.display_name = display_name
        user.locale = locale
        user.last_seen_at = now
        if shop_user.lang is None and user.lang is not None:
            shop_user.lang = user.lang
        user.lang = shop_user.lang
        user.banned = bool(shop_user.banned)
        await self.session.flush()
        return user, created

    async def set_lang(self, user_id: int, lang: str) -> None:
        user = await self.session.get(DiscordUser, user_id)
        if user is not None:
            user.lang = lang
        shop_user = await self.session.get(User, user_id)
        if shop_user is not None:
            shop_user.lang = lang

    async def set_dm_channel(self, user_id: int, channel_id: int) -> None:
        user = await self.session.get(DiscordUser, user_id)
        if user is not None:
            user.dm_channel_id = channel_id
