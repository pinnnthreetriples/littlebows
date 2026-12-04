from dataclasses import replace

from shop_bot.db.models.content import Screen
from shop_bot.handlers.admin.screen_pending import PREVIEW_HEAD, pending_from, pending_media
from shop_bot.repos.uow import Uow
from shop_bot.services.entities import utf16_len
from shop_bot.services.limits import CAPTION_LIMIT
from shop_bot.services.render import Media, Rendered
from shop_bot.services.screens import compose, screen_media, set_screen_media


def test_a_photo_becomes_a_media_and_a_media_photo_stays_a_photo() -> None:
    assert Rendered("t", photo="p").media == Media("p", "photo")
    only = Rendered("t", media=Media("p", "photo", spoiler=True))
    assert only.photo == "p" and only.media is not None and only.media.spoiler


def test_a_gif_or_a_video_has_no_photo() -> None:
    for kind in ("animation", "video"):
        assert Rendered("t", media=Media("f", kind)).photo is None
    assert Rendered("t", media=Media("f", "video"), photo="p").photo is None


def test_dropping_the_media_of_a_copy_drops_the_photo_too() -> None:
    shown = Rendered("t", photo="p")
    bare = replace(shown, media=None, photo=None)
    assert bare.media is None and bare.photo is None
    assert replace(shown, text="u").media == Media("p")


def test_media_is_set_and_read_back_with_its_flags() -> None:
    screen = Screen(key="k")
    set_screen_media(screen, Media("f", "animation", True, True))
    assert screen_media(screen) == Media("f", "animation", True, True)
    set_screen_media(screen, None)
    assert screen_media(screen) is None
    assert (screen.media_kind, screen.media_spoiler, screen.media_caption_above) == (
        "photo",
        False,
        False,
    )


def test_a_pending_change_without_a_kind_is_a_photo() -> None:
    assert pending_media({"photo": "x"}) == Media("x", "photo")
    assert pending_media({"photo": "x", "kind": ""}) == Media("x", "photo")
    assert pending_media({"photo": "", "kind": "video"}) is None
    kept = pending_media({"photo": "x", "kind": "video", "spoiler": True, "above": True})
    assert kept == Media("x", "video", True, True)


async def test_compose_carries_the_screens_media(uow: Uow) -> None:
    screen = await uow.screens.get("main")
    assert screen is not None
    set_screen_media(screen, Media("gif", "animation", True, False))
    rendered = await compose(uow, "main")
    assert rendered.media == Media("gif", "animation", True, False) and rendered.photo is None
    own = await compose(uow, "main", media=Media("other", "video"))
    assert own.media == Media("other", "video")
    assert (await compose(uow, "main", no_media=True)).media is None


async def test_a_text_without_media_keeps_the_whole_4096(uow: Uow) -> None:
    long = "а" * 3000
    rendered = await compose(uow, "main", body=(long, []), no_media=True)
    assert rendered.text == long


async def test_the_preview_head_is_cut_in_with_the_text(uow: Uow) -> None:
    screen = await uow.screens.get("main")
    assert screen is not None
    pending = pending_from(screen) | {
        "text": "а" * CAPTION_LIMIT,
        "photo": "gif",
        "kind": "animation",
    }
    media = pending_media(pending)
    rendered = await compose(
        uow, "main", body=(pending["text"], []), media=media, head=PREVIEW_HEAD
    )
    assert rendered.text.startswith(PREVIEW_HEAD)
    assert utf16_len(rendered.text) <= CAPTION_LIMIT and rendered.text.endswith("…")
