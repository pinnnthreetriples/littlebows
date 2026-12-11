"""A Lottie drawn into a small looping animated WebP (render.py)."""

import io
import json

import pytest
from PIL import Image

from shop_bot.webchat import render
from shop_bot.webchat.files import Missing
from tests.webchat.lottie import pulse


def drawn(animation: dict) -> Image.Image:
    return Image.open(io.BytesIO(render.webp(json.dumps(animation).encode())))


def test_an_animation_becomes_a_small_looping_webp_of_its_length() -> None:
    picture = drawn(pulse(frames=60, rate=30))  # 2 s
    assert picture.format == "WEBP" and picture.is_animated
    assert picture.size == (render.SIZE, render.SIZE)
    assert picture.n_frames == 41 and picture.info["loop"] == 0  # 20 a second, for ever


def test_its_edges_keep_their_colour() -> None:
    first = drawn(pulse()).convert("RGBA")
    edges = [first.getpixel((x, y)) for x in range(render.SIZE) for y in range(render.SIZE)]
    edges = [pixel for pixel in edges if 40 < pixel[3] < 200]
    assert edges and min(red for red, *_ in edges) > 200  # the circle's red, not darkened


def test_a_wide_animation_keeps_its_shape() -> None:
    assert drawn(pulse(width=400, height=200)).size == (48, 24)


def test_a_long_animation_is_cut() -> None:
    long = drawn(pulse(frames=30 * 60, rate=30))  # a minute
    played = 0
    for index in range(long.n_frames):  # frames alike in a row are merged into one
        long.seek(index)
        long.load()
        played += long.info["duration"]
    assert played == render.MAX_SECONDS * 1000


def test_the_drawing_is_the_light_one() -> None:
    # Picked by eye at 3x zoom against 56 px, 25 frames, 50/30: the same look, 40% fewer bytes.
    assert (render.SIZE, render.FPS, render.QUALITY, render.ALPHA_QUALITY) == (48, 20, 40, 20)
    assert render.VERSION == 2  # any change of the four above needs a new one


def test_a_telegram_emoji_is_much_smaller_than_before(monkeypatch: pytest.MonkeyPatch) -> None:
    lottie = json.dumps(pulse(frames=180, rate=60)).encode()  # 3 s, like Telegram's
    light = render.webp(lottie)
    assert Image.open(io.BytesIO(light)).n_frames == 60
    for name, value in (("SIZE", 56), ("FPS", 25), ("QUALITY", 50), ("ALPHA_QUALITY", 30)):
        monkeypatch.setattr(render, name, value)
    assert len(light) < 0.75 * len(render.webp(lottie))  # Telegram's own: 0.6


@pytest.mark.parametrize(
    "data",
    [b"\xff\xfe not text", b"garbage", b"{}", json.dumps({"v": "5.5.2", "layers": []}).encode()],
    ids=["bytes", "garbage", "empty", "no size"],
)
def test_what_is_no_animation_is_missing(data: bytes) -> None:
    with pytest.raises(Missing):
        render.webp(data)
