"""Pictures the bot draws itself, uploaded to Telegram once.

A drawn picture (`Media.upload`) goes to Telegram as bytes the first time; the file id Telegram
gives back is kept under the picture's key, and the next screen with the same key sends that
id instead. The ids live in memory: after a restart a picture is uploaded again, which costs
one upload."""

from collections import OrderedDict

from aiogram.types import BufferedInputFile, Message

from shop_bot.services.render import Media

KEEP = 512  # keys remembered; the oldest go first
_known: OrderedDict[str, str] = OrderedDict()


def known(key: str) -> str | None:
    """The Telegram file id of the picture uploaded under `key`, if it was."""
    found = _known.get(key)
    if found is not None:
        _known.move_to_end(key)
    return found


def remember(key: str, file_id: str) -> None:
    _known[key] = file_id
    _known.move_to_end(key)
    while len(_known) > KEEP:
        _known.popitem(last=False)


def forget_all() -> None:
    _known.clear()


def source(media: Media) -> str | BufferedInputFile:
    """What to hand Telegram for the media: its file id, or the bytes of a drawn picture that
    was not uploaded yet."""
    if media.upload is None:
        return media.file_id
    return known(media.file_id) or BufferedInputFile(media.upload, filename="card.png")


def note(media: Media | None, message: Message | bool | None) -> None:
    """After a drawn picture went out: keep the file id Telegram gave it."""
    if media is None or media.upload is None or not isinstance(message, Message):
        return
    if media.file_id in _known:
        return
    file_id = _file_id(message)
    if file_id is not None:
        remember(media.file_id, file_id)


def _file_id(message: Message) -> str | None:
    if message.photo:
        return message.photo[-1].file_id
    found = message.animation or message.video
    return found.file_id if found else None
