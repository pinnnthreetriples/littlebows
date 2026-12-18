"""The blurred piece of a video: a 960 × 640 sheet of 24 cells, cut by the bundled ffmpeg."""

import io
import subprocess
from pathlib import Path

import imageio_ffmpeg
import pytest
from PIL import Image

from shop_bot.services.peek_cut import CELL, COLS, ROWS, CutError, cut, length


def clip(path: Path, seconds: float) -> Path:
    """A test video: ffmpeg's colour bars, wider than tall."""
    # The bundled ffmpeg with fixed arguments: nothing from outside reaches the command.
    subprocess.run(  # noqa: S603
        [imageio_ffmpeg.get_ffmpeg_exe(), "-y", "-loglevel", "error", "-f", "lavfi"]
        + ["-i", "testsrc=size=320x180:rate=25", "-t", str(seconds), "-c:v", "mpeg4", str(path)],
        check=True,
    )
    return path


async def test_a_video_gives_a_sheet_of_24_blurred_cells(tmp_path: Path) -> None:
    video = clip(tmp_path / "v.mp4", 4)
    assert 3.9 < await length(video) < 4.1
    picture = Image.open(io.BytesIO(await cut(video)))
    assert picture.format == "WEBP"
    assert picture.size == (CELL * COLS, CELL * ROWS)
    # Strong blur: neighbouring pixels differ little, where the bars' edges were sharp.
    gray = picture.convert("L")
    row = [int(gray.getpixel((x, CELL // 2))) for x in range(CELL)]  # sharp bars: 100 and more
    assert max(abs(a - b) for a, b in zip(row, row[1:], strict=False)) < 40


async def test_a_very_short_video_still_fills_every_cell(tmp_path: Path) -> None:
    picture = Image.open(io.BytesIO(await cut(clip(tmp_path / "v.mp4", 0.3))))
    last = picture.crop((CELL * (COLS - 1), CELL * (ROWS - 1), CELL * COLS, CELL * ROWS))
    assert last.getextrema()[0][1] > 0  # not left black


async def test_a_file_that_is_not_a_video_is_refused(tmp_path: Path) -> None:
    junk = tmp_path / "junk"
    junk.write_bytes(b"not a video at all")
    with pytest.raises(CutError):
        await cut(junk)
