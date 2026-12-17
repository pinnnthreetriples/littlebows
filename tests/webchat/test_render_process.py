"""The drawing runs in a process of its own, stopped after render.SECONDS (render.drawn); a Lottie
of an absurd size, rate or length is refused before a frame is drawn."""

import asyncio
import io
import json
import time
from types import SimpleNamespace
from typing import Any

import pytest
from PIL import Image

from shop_bot.webchat import render
from shop_bot.webchat.missing import Missing
from tests.webchat.lottie import pulse


@pytest.fixture
def children(monkeypatch: pytest.MonkeyPatch) -> list[asyncio.subprocess.Process]:
    """The drawing processes started."""
    started: list[asyncio.subprocess.Process] = []
    real = asyncio.create_subprocess_exec

    async def spy(*args: Any, **kwargs: Any) -> asyncio.subprocess.Process:
        child = await real(*args, **kwargs)
        started.append(child)
        return child

    monkeypatch.setattr(asyncio, "create_subprocess_exec", spy)
    return started


async def test_an_animation_is_drawn_in_its_own_process(children) -> None:
    picture = Image.open(io.BytesIO(await render.drawn(json.dumps(pulse()).encode())))
    assert picture.format == "WEBP" and picture.n_frames == 41
    assert [child.returncode for child in children] == [0]


async def test_what_is_no_animation_is_missing_with_the_reason(children) -> None:
    with pytest.raises(Missing, match="not a Lottie"):
        await render.drawn(b"garbage")
    assert children[0].returncode == 1


async def test_a_crash_of_the_drawing_is_only_missing(children, monkeypatch) -> None:
    monkeypatch.setattr(render, "CHILD", "import os; os._exit(3)")  # rlottie fell over
    with pytest.raises(Missing):
        await render.drawn(b"{}")
    assert children[0].returncode != 0


async def test_a_slow_drawing_is_stopped(children, monkeypatch) -> None:
    monkeypatch.setattr(render, "CHILD", "import time; time.sleep(60)")
    monkeypatch.setattr(render, "SECONDS", 0.5)
    began = time.monotonic()
    with pytest.raises(Missing, match="not drawn in"):
        await render.drawn(b"{}")
    assert time.monotonic() - began < 10
    assert children[0].returncode is not None  # killed, not left behind


async def test_a_drawing_given_up_leaves_no_process(children, monkeypatch) -> None:
    monkeypatch.setattr(render, "CHILD", "import time; time.sleep(60)")
    drawing = asyncio.create_task(render.drawn(b"{}"))
    while not children:
        await asyncio.sleep(0.01)
    drawing.cancel()  # the visitor left, the bot stops
    with pytest.raises(asyncio.CancelledError):
        await drawing
    assert children[0].returncode is not None


@pytest.mark.parametrize(
    "animation",
    [pulse(width=10_000), pulse(rate=1000, frames=1000), pulse(frames=10**7)],
    ids=["huge", "too fast", "too long"],
)
def test_an_absurd_animation_is_refused(animation) -> None:
    with pytest.raises(Missing, match="absurd"):
        render.webp(json.dumps(animation).encode())


def _pipes(data: bytes) -> tuple[SimpleNamespace, SimpleNamespace]:
    stdin = SimpleNamespace(buffer=io.BytesIO(data))
    stdout = SimpleNamespace(buffer=io.BytesIO(), flush=lambda: None)
    return stdin, stdout


def test_the_drawing_process_answers_on_its_pipes(monkeypatch) -> None:
    monkeypatch.setattr(render, "_limits", lambda: None)  # not in the tests' own process
    stdin, stdout = _pipes(json.dumps(pulse()).encode())
    monkeypatch.setattr("sys.stdin", stdin)
    monkeypatch.setattr("sys.stdout", stdout)
    render.main()
    assert Image.open(io.BytesIO(stdout.buffer.getvalue())).format == "WEBP"
    stdin, stdout = _pipes(b"garbage")
    monkeypatch.setattr("sys.stdin", stdin)
    with pytest.raises(SystemExit, match="Missing: not a Lottie"):
        render.main()
