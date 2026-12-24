"""Unit tests for custom peek cutting, dynamic WebP grids, filmstrips, and temp cache pruning."""

import io
import os
from pathlib import Path

import pytest
from PIL import Image

from shop_bot.services import peek_cache, peek_cut, peek_studio
from shop_bot.services.errors import Notice
from shop_bot.services.games.peek import address


def _img(color: tuple[int, int, int] = (80, 120, 200)) -> Image.Image:
    return Image.new("RGB", (peek_cut.CELL, peek_cut.CELL), color)


def test_a_frame_of_the_owners_piece_is_blurred_into_a_smaller_cell() -> None:
    cell = peek_cut.CUSTOM_CELL
    assert peek_cut.blurred(_img(), 4.0).size == (peek_cut.CELL, peek_cut.CELL)
    assert peek_cut.blurred(_img(), 4.0, cell).size == (cell, cell)


@pytest.mark.parametrize(("count", "max_side"), [(1, 96), (24, 480), (60, 768), (120, 1056)])
def test_custom_sheet_stays_small_in_the_phones_memory(count: int, max_side: int) -> None:
    data = peek_cut.custom_sheet([_img() for _ in range(count)], blur=2.0)
    im = Image.open(io.BytesIO(data))
    assert im.format == "WEBP"
    assert max(im.size) == max_side
    cell = peek_cut.CUSTOM_CELL
    assert (im.width // cell) * (im.height // cell) >= count


async def test_cut_clips_splices_segments_and_handles_empty(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    calls: list[tuple[float, int]] = []

    async def fake_segment(_src: Path, start: float, count: int, _dur: float | None = None):
        calls.append((start, count))
        return [_img()] * count

    monkeypatch.setattr(peek_cut, "segment", fake_segment)
    src = tmp_path / "a.mp4"
    src.write_bytes(b"0")
    data, total, counts = await peek_cut.cut_clips(src, [(1.0, 2.5), (5.0, 7.0)], blur=1.5)
    assert total == 35 and counts == [15, 20]
    assert Image.open(io.BytesIO(data)).format == "WEBP"
    assert calls == [(1.0, 15), (5.0, 20)]


async def test_cut_clips_falls_back_or_raises_on_empty(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    async def empty(_src: Path, _start: float, _count: int, _dur: float | None = None):
        return []

    monkeypatch.setattr(peek_cut, "segment", empty)
    with pytest.raises(peek_cut.CutError):
        await peek_cut.cut_clips(tmp_path / "a.mp4", [(1.0, 2.0)], blur=0.0)


async def test_filmstrip_returns_jpeg_and_raises_on_empty(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    async def ok(*_args: str):
        return b"\xff\xd8jpg", b""

    monkeypatch.setattr(peek_cut, "_ffmpeg", ok)
    assert await peek_cut.filmstrip(tmp_path / "v.mp4", 10.0) == b"\xff\xd8jpg"

    async def blank(*_args: str):
        return b"", b"err"

    monkeypatch.setattr(peek_cut, "_ffmpeg", blank)
    with pytest.raises(peek_cut.CutError):
        await peek_cut.filmstrip(tmp_path / "v.mp4", 10.0)


def test_address_keeps_legacy_and_encodes_custom_frames_and_cuts() -> None:
    tok = "a" * 22
    assert address(tok) == f"/next/peek/{tok}.webp"
    assert address(tok, 40, [{"start": 1, "end": 5, "frames": 40}]) == f"/next/peek/{tok}.webp?f=40"
    clips = [{"start": 1, "end": 3, "frames": 20}, {"start": 8, "end": 10, "frames": 20}]
    assert address(tok, 40, clips) == f"/next/peek/{tok}.webp?f=40&m=0,20"


def test_check_clips_and_blur_validation() -> None:
    assert peek_studio.check_clips([{"start": 1, "end": 3.5}], 10.0) == [(1.0, 3.5)]
    assert peek_studio.check_blur(3) == 3.0 and peek_studio.check_blur(3.26) == 3.3
    for bad in (
        [],
        [{"start": 1, "end": 1.1}],
        [{"start": 1.0050001, "end": 1.205}],
        [{"start": float("nan"), "end": 5.0}],
        [{"start": 0, "end": float("inf")}],
        [{"start": 0, "end": 13}],
        ["bad"],
        [{"start": True, "end": 2}],
        [{"start": 8, "end": 12}],
    ):
        with pytest.raises(Notice):
            peek_studio.check_clips(bad, 10.0)
    # weaker than the automatic blur: the piece would show the video
    for bad_blur in (True, "3", 0, 2.9, 9.0, float("nan"), float("inf")):
        with pytest.raises(Notice):
            peek_studio.check_blur(bad_blur)


def test_prune_cache_evicts_expired_and_lru(tmp_path: Path) -> None:
    root = peek_cache.cache_root(tmp_path)
    root.mkdir(parents=True)
    now = 10_000.0
    (root / "junk.mp4").write_bytes(b"x")
    for lid, age in ((1, 3000), (2, 40), (3, 30), (4, 20), (5, 10)):
        p = root / f"{lid}.mp4"
        p.write_bytes(b"0" * 100)
        os.utime(p, (now - age, now - age))
        (root / f"{lid}.strip.jpg").write_bytes(b"s")
    with peek_cache.pin(3):
        peek_cache.prune_cache(tmp_path, keep=2, now=now)
        # 1 expired; 2 (keep) + 3 (pin) + newest 5 kept -> 4 evicted
        assert not (root / "1.mp4").exists() and not (root / "1.strip.jpg").exists()
        assert (root / "2.mp4").exists() and (root / "3.mp4").exists() and (root / "5.mp4").exists()
        assert not (root / "4.mp4").exists()
    p6 = root / "6.mp4"
    p6.write_bytes(b"0" * 100)
    os.utime(p6, (now - 5, now - 5))
    peek_cache.prune_cache(tmp_path, keep=2, now=now)
    # pin released: 2 (keep) + newest 6, 5 kept -> 3 evicted
    assert (root / "2.mp4").exists() and (root / "5.mp4").exists() and (root / "6.mp4").exists()
    assert not (root / "3.mp4").exists()
    peek_cache.clear_cache(tmp_path)
    assert not root.exists()


async def test_peek_cache_download_strip_and_fallback_branches(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    from unittest.mock import AsyncMock

    from shop_bot.services import bot_api, peek_queue

    # _download_to both public & local bot api + error cleanup
    dest = tmp_path / "c" / "1.mp4"
    bot = AsyncMock()
    bot.download = AsyncMock(
        side_effect=lambda _f, destination, timeout=120: destination.write_bytes(b"pub")
    )
    monkeypatch.setattr(peek_queue, "on_local", lambda _b: False)
    await peek_cache._download_to(bot, "fid", dest)
    assert dest.read_bytes() == b"pub"

    monkeypatch.setattr(peek_queue, "on_local", lambda _b: True)
    monkeypatch.setattr(
        bot_api, "download", AsyncMock(side_effect=lambda _b, _f, p: p.write_bytes(b"loc"))
    )
    await peek_cache._download_to(bot, "fid", dest)
    assert dest.read_bytes() == b"loc"

    monkeypatch.setattr(bot_api, "download", AsyncMock(side_effect=OSError("disk")))
    with pytest.raises(OSError):
        await peek_cache._download_to(bot, "fid", dest)
    assert not dest.with_suffix(".mp4.part").exists()

    # _ensure_strip CutError returns None
    monkeypatch.setattr(peek_cut, "filmstrip", AsyncMock(side_effect=peek_cut.CutError("no")))
    assert await peek_cache._ensure_strip(dest, tmp_path / "s.jpg", 5.0) is None

    # _from_cache with corrupt meta probes duration again; CutError removes file
    vpath = peek_cache.video_file(tmp_path, 7)
    spath = peek_cache.strip_file(tmp_path, 7)
    vpath.parent.mkdir(parents=True, exist_ok=True)
    vpath.write_bytes(b"mp4")
    peek_cache._meta_file(tmp_path, 7).write_text("bad-json", encoding="utf-8")
    monkeypatch.setattr(peek_cut, "length", AsyncMock(return_value=12.0))
    got = await peek_cache._from_cache(tmp_path, 7, vpath, spath, None)
    assert got.duration == 12.0 and got.video_path == vpath

    peek_cache._meta_file(tmp_path, 7).unlink()
    monkeypatch.setattr(peek_cut, "length", AsyncMock(side_effect=peek_cut.CutError("bad")))
    bad = await peek_cache._from_cache(tmp_path, 7, vpath, spath, None)
    assert bad.video_path is None and not vpath.exists()
