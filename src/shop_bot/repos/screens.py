from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.content import Button, Screen, ScreenVersion

KEEP_VERSIONS = 10


class ScreenRepo:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def get(self, key: str) -> Screen | None:
        return await self.session.scalar(select(Screen).where(Screen.key == key))

    async def by_id(self, screen_id: int) -> Screen | None:
        return await self.session.get(Screen, screen_id)

    async def all(self) -> list[Screen]:
        return list((await self.session.scalars(select(Screen).order_by(Screen.id))).all())

    async def button(self, button_id: int) -> Button | None:
        return await self.session.get(Button, button_id)

    async def snapshot(self, screen: Screen, lang: str, text: str, entities: list[dict]) -> None:
        self.session.add(
            ScreenVersion(
                screen_id=screen.id,
                lang=lang,
                photo_file_id=screen.photo_file_id,
                media_kind=screen.media_kind,
                media_spoiler=screen.media_spoiler,
                media_caption_above=screen.media_caption_above,
                text=text,
                entities=list(entities),
            )
        )
        await self.session.flush()
        keep = (
            select(ScreenVersion.id)
            .where(ScreenVersion.screen_id == screen.id, ScreenVersion.lang == lang)
            .order_by(ScreenVersion.id.desc())
            .limit(KEEP_VERSIONS)
        )
        await self.session.execute(
            delete(ScreenVersion).where(
                ScreenVersion.screen_id == screen.id,
                ScreenVersion.lang == lang,
                ScreenVersion.id.not_in(keep),
            )
        )

    async def pop_version(self, screen: Screen, lang: str) -> ScreenVersion | None:
        version = await self.session.scalar(
            select(ScreenVersion)
            .where(ScreenVersion.screen_id == screen.id, ScreenVersion.lang == lang)
            .order_by(ScreenVersion.id.desc())
            .limit(1)
        )
        if version is not None:
            await self.session.delete(version)
        return version

    async def versions_count(self, screen_id: int, lang: str) -> int:
        stmt = select(func.count()).where(
            ScreenVersion.screen_id == screen_id, ScreenVersion.lang == lang
        )
        return int(await self.session.scalar(stmt) or 0)

    async def add_button(self, screen: Screen, **fields: object) -> Button:
        last_row = max((b.row for b in screen.buttons), default=-1)
        button = Button(screen_id=screen.id, row=last_row + 1, pos=0, **fields)
        self.session.add(button)
        await self.session.flush()
        await self.session.refresh(screen, ["buttons"])
        return button

    async def delete_button(self, button: Button) -> None:
        await self.session.delete(button)
        await self.session.flush()
