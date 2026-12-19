"""Cuts the blurred piece of a video: three short moments of it, eight frames each, as one picture
(a sheet of 6 × 4 cells of 160 px, row by row) that the game plays at 10 frames a second. The blur
and the grain added over it make the piece hint at the video, never show it.

ffmpeg comes with the Python package imageio-ffmpeg (a static build in the wheel), so the server
gets it from `uv sync` like any other dependency; it runs at the lowest priority, one thread.
"""

import asyncio
import io
import re
import shutil
from pathlib import Path

import imageio_ffmpeg
from PIL import Image, ImageChops, ImageFilter

CELL = 160
COLS, ROWS = 6, 4
PER = 8  # frames of one moment
FPS = 10
AT = (0.25, 0.5, 0.75)  # where the three moments start, as parts of the video's length
# The «medium» blur of the mockup of 17.12: the owner chose the strong one (6) then and asked for less
# on 19.12. The pieces cut before were cut again (alembic z8peekrecut).
BLUR = 3.0
GRAIN = 4.5
QUALITY = 72
SECONDS = 120  # one ffmpeg run may take this long
DURATION = re.compile(rb"Duration: (\d+):(\d\d):(\d\d(?:\.\d+)?)")
FRAME = CELL * CELL * 3


class CutError(Exception):
    """The file is not a video ffmpeg can read, or ffmpeg did not finish."""


async def _ffmpeg(*args: str) -> tuple[bytes, bytes]:
    exe = imageio_ffmpeg.get_ffmpeg_exe()
    nice = shutil.which("nice")
    cmd = [nice, "-n", "19", exe, *args] if nice else [exe, *args]
    proc = await asyncio.create_subprocess_exec(
        *cmd, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.PIPE
    )
    try:
        return await asyncio.wait_for(proc.communicate(), SECONDS)
    except TimeoutError as error:
        raise CutError("ffmpeg took too long") from error
    finally:
        if proc.returncode is None:  # timed out or cancelled: no ffmpeg is left running
            proc.kill()
            await proc.wait()


async def length(src: Path) -> float:
    """The video's length in seconds, from ffmpeg's description of the file."""
    _, err = await _ffmpeg("-hide_banner", "-i", str(src))
    found = DURATION.search(err)
    if found is None:
        raise CutError("not a video")
    hours, minutes, seconds = found.groups()
    return int(hours) * 3600 + int(minutes) * 60 + float(seconds)


async def moment(src: Path, start: float) -> list[Image.Image]:
    """Up to eight frames from `start`, each cropped to the middle square and made 160 px."""
    fit = f"fps={FPS},scale={CELL}:{CELL}:force_original_aspect_ratio=increase,crop={CELL}:{CELL}"
    out, _ = await _ffmpeg(
        *("-hide_banner", "-loglevel", "error", "-ss", f"{start:.2f}", "-i", str(src)),
        *("-frames:v", str(PER), "-vf", fit, "-an", "-threads", "1"),
        *("-pix_fmt", "rgb24", "-f", "rawvideo", "-"),
    )
    return [
        Image.frombytes("RGB", (CELL, CELL), out[i : i + FRAME])
        for i in range(0, len(out) - FRAME + 1, FRAME)
    ]


def blurred(frame: Image.Image) -> Image.Image:
    soft = frame.filter(ImageFilter.GaussianBlur(BLUR))
    grain = Image.effect_noise((CELL, CELL), GRAIN).convert("RGB")
    return ImageChops.add(soft, grain, scale=1.0, offset=-128)


def sheet(moments: list[list[Image.Image]]) -> bytes:
    """The 24 cells, row by row; a moment shorter than eight frames repeats its last one."""
    picture = Image.new("RGB", (CELL * COLS, CELL * ROWS))
    for m, frames in enumerate(moments):
        for k in range(PER):
            n = m * PER + k
            cell = blurred(frames[min(k, len(frames) - 1)])
            picture.paste(cell, ((n % COLS) * CELL, (n // COLS) * CELL))
    out = io.BytesIO()
    picture.save(out, "WEBP", quality=QUALITY)
    return out.getvalue()


async def cut(src: Path) -> bytes:
    """The piece of the video at `src` as a WebP picture."""
    total = await length(src)
    moments = []
    for part in AT:
        frames = await moment(src, total * part)
        if not frames:  # past the last frame of an odd file: from its start
            frames = await moment(src, 0)
        if not frames:
            raise CutError("no frames")
        moments.append(frames)
    return await asyncio.to_thread(sheet, moments)
