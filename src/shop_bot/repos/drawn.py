from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.drawn import DrawnFile

KEEP = 256  # pictures remembered; the oldest go first (a changed price leaves an old key)


class DrawnFileRepo:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def get(self, key: str) -> str | None:
        row = await self.session.get(DrawnFile, key)
        return row.file_id if row else None

    async def put(self, key: str, file_id: str) -> None:
        """Keeps the file id under `key`, and forgets the oldest beyond `KEEP`."""
        row = await self.session.get(DrawnFile, key)
        if row is None:
            self.session.add(DrawnFile(key=key, file_id=file_id))
        else:
            row.file_id = file_id
        await self.session.flush()
        newest = select(DrawnFile.key).order_by(DrawnFile.made_at.desc()).limit(KEEP)
        await self.session.execute(delete(DrawnFile).where(DrawnFile.key.not_in(newest)))
