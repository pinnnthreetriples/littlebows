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
    assert picture.n_frames == 51 and picture.info["loop"] == 0  # 25 a second, for ever


def test_its_edges_keep_their_colour() -> None:
    first = drawn(pulse()).convert("RGBA")
    edges = [first.getpixel((x, y)) for x in range(56) for y in range(56)]
    edges = [pixel for pixel in edges if 40 < pixel[3] < 200]
    assert edges and min(red for red, *_ in edges) > 200  # the circle's red, not darkened


def test_a_wide_animation_keeps_its_shape() -> None:
    assert drawn(pulse(width=400, height=200)).size == (56, 28)


def test_a_long_animation_is_cut() -> None:
    long = drawn(pulse(frames=30 * 60, rate=30))  # a minute
    played = 0
    for index in range(long.n_frames):  # frames alike in a row are merged into one
        long.seek(index)
        long.load()
        played += long.info["duration"]
    assert played == render.MAX_SECONDS * 1000


@pytest.mark.parametrize(
    "data",
    [b"\xff\xfe not text", b"garbage", b"{}", json.dumps({"v": "5.5.2", "layers": []}).encode()],
    ids=["bytes", "garbage", "empty", "no size"],
)
def test_what_is_no_animation_is_missing(data: bytes) -> None:
    with pytest.raises(Missing):
        render.webp(data)
