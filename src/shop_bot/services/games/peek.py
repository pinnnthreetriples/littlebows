"""The video preview («предпоказ», the owner's idea of 17.12, accepted 18.12): before a won video
is opened the page plays its strongly blurred piece (services/peek_queue.py makes them, only from
that very video). The page gets the pieces' addresses with the cards and the chests.

Off until the owner's switch `video_peek_enabled`: while it is off the page gets no address and the
server gives no piece, so nothing of a half-made feature reaches a player."""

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
