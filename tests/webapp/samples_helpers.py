"""Samples for the Mini App's tests: rows in the database and their files on disk."""

from pathlib import Path

from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.samples import Sample
from shop_bot.repos.uow import Uow

VIDEO_BYTES = bytes(range(256)) * 40  # 10 240 bytes: enough to ask for a part of it


async def add_sample(
    maker: async_sessionmaker,
    root: Path,
    title: str,
    *,
    visible: bool = True,
    position: int = 0,
    titles: dict | None = None,
    description: str = "",
) -> int:
    root.mkdir(parents=True, exist_ok=True)
    video, cover = f"v-{title}.mp4", f"c-{title}.jpg"
    (root / video).write_bytes(VIDEO_BYTES)
    (root / cover).write_bytes(b"jpeg")
    async with maker() as session:
        uow = Uow(session)
        sample = await uow.samples.add(
            Sample(
                position=position,
                title=title,
                description=description,
                titles=titles or {},
                texts={},
                video_file_id=f"file-{title}",
                video_path=video,
                cover_path=cover,
                visible=visible,
            )
        )
        await uow.commit()
        return sample.id
