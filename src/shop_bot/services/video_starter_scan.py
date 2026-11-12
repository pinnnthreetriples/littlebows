"""What the bot knows about the beginners' channel, as numbers for the admin screens.

Telegram does not let a bot read a channel's history. The bot knows the videos published while it
was an administrator and the posts the owner forwarded or linked, so «scan» means counting those.
"""

from dataclasses import dataclass

from shop_bot.db.models.videos import VideoLink


def has_file(link: VideoLink) -> bool:
    """The bot holds the video itself, so delivery can be repeated reliably."""
    return bool(link.file_id and link.file_unique_id and link.media_kind in ("video", "document"))


def post_number(link: VideoLink, numbers: dict[int, int]) -> int:
    return numbers.get(link.id, link.id)


def ready_videos(inventory: list[VideoLink], numbers: dict[int, int]) -> list[VideoLink]:
    """Active videos with a stored file, in the order of their post numbers."""
    ready = [v for v in inventory if v.active and has_file(v)]
    return sorted(ready, key=lambda v: (post_number(v, numbers), v.id))


@dataclass(frozen=True)
class Scan:
    total: int
    ready: int
    disabled: int
    without_file: list[int]  # post numbers
    loose: list[int]  # ids of ready videos that are not in the order yet
    first_post: int | None
    last_post: int | None


def scan(inventory: list[VideoLink], order: list[VideoLink], numbers: dict[int, int]) -> Scan:
    ready = ready_videos(inventory, numbers)
    placed = {v.id for v in order}
    posts = sorted(post_number(v, numbers) for v in inventory)
    return Scan(
        total=len(inventory),
        ready=len(ready),
        disabled=sum(1 for v in inventory if not v.active),
        without_file=sorted(
            post_number(v, numbers) for v in inventory if v.active and not has_file(v)
        ),
        loose=[v.id for v in ready if v.id not in placed],
        first_post=posts[0] if posts else None,
        last_post=posts[-1] if posts else None,
    )
