"""The video preview («предпоказ», the owner's idea of 17.12, accepted 18.12): before a won video
is opened the page plays its strongly blurred piece (services/peek_queue.py makes them, only from
that very video). The page gets the pieces' addresses with the cards and the chests.

Off until the owner's switch `video_peek_enabled`: while it is off the page gets no address and the
server gives no piece, so nothing of a half-made feature reaches a player. The owner takes the piece
away from a video he doubts (handlers/admin/video_link.py): it is deleted and never made again."""

from pathlib import Path

from shop_bot.db.models.videos import VideoLink
from shop_bot.repos.uow import Uow

SWITCH = "video_peek_enabled"
PATH = "/next/peek/"


async def on(uow: Uow) -> bool:
    return await uow.settings.get_bool(SWITCH)


def address(token: str) -> str:
    return f"{PATH}{token}.webp"


async def addresses(uow: Uow, links: list[VideoLink]) -> list[str]:
    """The pieces' addresses in the order of `links`; "" for a video that has none."""
    if not links or not await on(uow):
        return [""] * len(links)
    made = await uow.peeks.tokens([link.id for link in links])
    return [address(made[link.id]) if link.id in made else "" for link in links]


def file_of(peeks_dir: Path, token: str) -> Path:
    return peeks_dir / f"{token}.webp"


async def take_away(uow: Uow, link_id: int, peeks_dir: Path) -> None:
    """The video gets no piece: the made one is deleted, and the queue never makes it again."""
    row = await uow.peeks.keep(link_id)
    if row.token:
        file_of(peeks_dir, row.token).unlink(missing_ok=True)
    row.state, row.token, row.error = "off", None, ""


async def give_back(uow: Uow, link_id: int) -> None:
    """Undoes `take_away`: the queue makes the piece again."""
    row = await uow.peeks.get(link_id)
    if row is not None and row.state == "off":
        await uow.peeks.drop(row)
