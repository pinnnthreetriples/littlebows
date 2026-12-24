"""Cuts the blurred piece of a video: three short moments of it, eight frames each, as one picture
(a sheet of 6 × 4 cells of 160 px, row by row) that the game plays at 10 frames a second. The blur
and the grain added over it make the piece hint at the video, never show it.

Custom cuts from the Mini App preview editor (`cut_clips`) splice 1..6 owner-selected segments
(up to 12 s total, 120 frames at 10 fps) into a dynamic grid of smaller cells (CUSTOM_CELL), with an
owner-selected blur radius, never weaker than the automatic one. `filmstrip` builds a compact horizontal JPEG strip for the
timeline scrubber.

ffmpeg comes with the Python package imageio-ffmpeg (a static build in the wheel), so the server
gets it from `uv sync` like any other dependency; it runs at the lowest priority, one thread.
"""

import asyncio
import io
import math
import re
import shutil
from collections.abc import Sequence
from pathlib import Path

import imageio_ffmpeg
from PIL import Image, ImageChops, ImageFilter

CELL = 160
COLS, ROWS = 6, 4
# The cells of the owner's own piece: up to 120 of them lie in a phone's graphics memory, 12 MB at
# 160 px and 4.5 MB at 96. After a blur of BLUR or more the smaller cell looks the same (54 dB).
CUSTOM_CELL = 96
MAX_COLS = 12
PER = 8  # frames of one moment
FPS = 10
AT = (0.25, 0.5, 0.75)  # where the three moments start, as parts of the video's length
# The «medium» blur of the mockup of 17.12: the owner chose the strong one (6) then and asked for less
# on 19.12. The pieces cut before were cut again (alembic z8peekrecut).
BLUR = 3.0
BLUR_MIN, BLUR_MAX = BLUR, 8.0  # a piece hints at the video, never shows it
GRAIN = 4.5
QUALITY = 72
SECONDS = 120  # one ffmpeg run may take this long
MAX_CLIPS = 6
MIN_CLIP = 0.2
MIN_TOTAL = 0.5
MAX_TOTAL = 12.0
MAX_FRAMES = int(MAX_TOTAL * FPS)
STRIP_COUNT = 16
STRIP_H = 64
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


async def segment(
    src: Path, start: float, count: int, duration: float | None = None
) -> list[Image.Image]:
    """Up to `count` frames from `start`, each cropped to the middle square and made 160 px."""
    fit = f"fps={FPS},scale={CELL}:{CELL}:force_original_aspect_ratio=increase,crop={CELL}:{CELL}"
    dur_args = ("-t", f"{duration:.3f}") if duration is not None else ()
    out, _ = await _ffmpeg(
        *("-hide_banner", "-loglevel", "error", "-ss", f"{max(0.0, start):.3f}", "-i", str(src)),
        *dur_args,
        *("-frames:v", str(max(1, count)), "-vf", fit, "-an", "-threads", "1"),
        *("-pix_fmt", "rgb24", "-f", "rawvideo", "-"),
    )
    return [
        Image.frombytes("RGB", (CELL, CELL), out[i : i + FRAME])
        for i in range(0, len(out) - FRAME + 1, FRAME)
    ]


async def moment(src: Path, start: float) -> list[Image.Image]:
    """Up to eight frames from `start`, each cropped to the middle square and made 160 px."""
    return await segment(src, start, PER)


def blurred(frame: Image.Image, blur: float = BLUR, cell: int = CELL) -> Image.Image:
    soft = frame.filter(ImageFilter.GaussianBlur(blur))
    if cell != CELL:
        soft = soft.resize((cell, cell), Image.Resampling.LANCZOS)
    grain = Image.effect_noise((cell, cell), GRAIN).convert("RGB")
    return ImageChops.add(soft, grain, scale=1.0, offset=-128)


def _pack(
    frames: Sequence[Image.Image], cols: int, rows: int, blur: float, cell: int = CELL
) -> bytes:
    picture = Image.new("RGB", (cell * cols, cell * rows))
    for n, frame in enumerate(frames):
        picture.paste(blurred(frame, blur, cell), ((n % cols) * cell, (n // cols) * cell))
    out = io.BytesIO()
    picture.save(out, "WEBP", quality=QUALITY)
    return out.getvalue()


def sheet(moments: list[list[Image.Image]], blur: float = BLUR) -> bytes:
    """The 24 cells, row by row; a moment shorter than eight frames repeats its last one."""
    flat = [frames[min(k, len(frames) - 1)] for frames in moments for k in range(PER)]
    return _pack(flat, COLS, ROWS, blur)


def custom_sheet(frames: Sequence[Image.Image], blur: float = BLUR) -> bytes:
    """Packs 1..MAX_FRAMES frames into a compact square-ish WebP grid of CUSTOM_CELL cells."""
    total = len(frames)
    cols = min(MAX_COLS, max(1, math.ceil(math.sqrt(total))))
    rows = max(1, math.ceil(total / cols))
    return _pack(frames, cols, rows, blur, CUSTOM_CELL)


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


async def cut_clips(
    src: Path, clips: Sequence[tuple[float, float]], blur: float = BLUR
) -> tuple[bytes, int, list[int]]:
    """Cuts and splices `clips` [(start, end), ...] with `blur` into a dynamic WebP sheet.
    Returns (webp_bytes, total_frames, per_clip_frame_counts)."""
    all_frames: list[Image.Image] = []
    counts: list[int] = []
    left = MAX_FRAMES
    for idx, (start, end) in enumerate(clips):
        remaining = len(clips) - idx - 1
        budget = left - remaining
        if budget <= 0:
            break
        dur = max(MIN_CLIP, end - start)
        want = min(budget, max(1, round(dur * FPS)))
        got = await segment(src, start, want, dur)
        if not got:
            got = await segment(src, max(0.0, start - 0.5), 1)
        if not got:
            raise CutError("no frames in clip")
        all_frames.extend(got)
        counts.append(len(got))
        left -= len(got)
    if not all_frames:
        raise CutError("no frames")
    data = await asyncio.to_thread(custom_sheet, all_frames, blur)
    return data, len(all_frames), counts


async def filmstrip(src: Path, duration: float, count: int = STRIP_COUNT) -> bytes:
    """Builds a single horizontal JPEG strip of `count` thumbnails for the timeline scrubber.
    Tries keyframe-only decoding first (10-50x faster on 1-core VPS) and falls back if empty."""
    rate = count / max(duration, 0.5)
    vf = f"fps={rate:.4f},scale=-2:{STRIP_H},tile={count}x1"
    tail = (
        *("-vf", vf, "-frames:v", "1", "-an", "-threads", "1"),
        *("-q:v", "6", "-f", "image2pipe", "-vcodec", "mjpeg", "-"),
    )
    out, _ = await _ffmpeg(
        "-hide_banner", "-loglevel", "error", "-skip_frame", "nokey", "-i", str(src), *tail
    )
    if not out:
        out, _ = await _ffmpeg("-hide_banner", "-loglevel", "error", "-i", str(src), *tail)
    if not out:
        raise CutError("strip failed")
    return out
