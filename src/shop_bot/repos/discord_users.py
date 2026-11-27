from datetime import UTC, datetime

from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.discord import DiscordUser


class DiscordUserRepo:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def get(self, user_id: int) -> DiscordUser | None:
        return await self.session.get(DiscordUser, user_id)

    async def touch(
        self, user_id: int, username: str | None, display_name: str, locale: str | None
    ) -> tuple[DiscordUser, bool]:
        """Remembers who wrote and when; the second item is True for a user seen first."""
        now = datetime.now(UTC).replace(tzinfo=None)
        user = await self.session.get(DiscordUser, user_id)
        if user is None:
            user = DiscordUser(
                id=user_id,
                username=username,
                display_name=display_name,
                locale=locale,
                last_seen_at=now,
            )
            self.session.add(user)
            await self.session.flush()
            return user, True
        user.username = username
        user.display_name = display_name
        user.locale = locale
        user.last_seen_at = now
        return user, False

    async def set_lang(self, user_id: int, lang: str) -> None:
        user = await self.session.get(DiscordUser, user_id)
        if user is not None:
            user.lang = lang
