"""Mini App video preview editor API (/api/admin/peeks* and /media/peek-src/*)."""

import asyncio
from pathlib import Path
from unittest.mock import AsyncMock

import pytest
from aiogram.exceptions import TelegramAPIError, TelegramBadRequest
from aiogram.methods import GetFile
from aiohttp.test_utils import TestClient
from PIL import Image
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.video_peek import VideoPeek
from shop_bot.db.models.videos import VideoLink
from shop_bot.repos.uow import Uow
from shop_bot.services import peek_cache, peek_cut, peek_queue
from shop_bot.services.games.peek import SWITCH, file_of
from shop_bot.webapp import admin_peeks, signed
from tests.handlers.harness import TEST_TOKEN
from tests.webapp.conftest import ADMIN, PLAYER, auth


async def _seed_videos(maker: async_sessionmaker, peeks_dir: Path) -> list[int]:
    peeks_dir.mkdir(parents=True, exist_ok=True)
    async with maker() as session:
        uow = Uow(session)
        links = [
            VideoLink(url="https://t.me/c/100/1", file_id="fid1", active=True),
            VideoLink(url="https://t.me/c/100/2", file_id="fid2", active=True),
            VideoLink(url="https://t.me/c/100/3", file_id="fid3", active=True),
            VideoLink(url="https://t.me/c/100/4", file_id="fid4", active=True),
            VideoLink(url="https://mega.nz/ext", active=True),
        ]
        for ln in links:
            session.add(ln)
        await session.flush()
        tok1, tok2 = "A" * 22, "B" * 22
        file_of(peeks_dir, tok1).write_bytes(b"RIFFwebp")
        file_of(peeks_dir, tok2).write_bytes(b"RIFFwebp")
        session.add(VideoPeek(link_id=links[0].id, state="ready", token=tok1, manual=False))
        session.add(
            VideoPeek(
                link_id=links[1].id,
                state="ready",
                token=tok2,
                manual=True,
                blur=2.0,
                frames=40,
                clips=[{"start": 1.0, "end": 5.0, "frames": 40}],
            )
        )
        session.add(VideoPeek(link_id=links[2].id, state="off"))
        await uow.settings.set(SWITCH, "1")
        await uow.commit()
        return [ln.id for ln in links]


@pytest.fixture
def peeks_dir(tmp_path: Path, config: Settings) -> Path:
    config.peeks_dir = tmp_path / "peeks"
    return config.peeks_dir


async def settled(web: TestClient, link_id: int) -> dict:
    """What the page ends up with: it asks again while the video is prepared or its piece cut."""
    for _ in range(200):
        r = await web.get(f"/api/admin/peeks/{link_id}", headers=auth(ADMIN))
        assert r.status == 200
        item = await r.json()
        if not item["preparing"] and not item["cutting"]:
            return item
        await asyncio.sleep(0.01)
    raise AssertionError("the video is never ready")


async def test_player_cannot_access_peek_editor_or_source_media(
    web: TestClient, sessionmaker: async_sessionmaker, peeks_dir: Path
) -> None:
    ids = await _seed_videos(sessionmaker, peeks_dir)
    assert (await web.get("/api/admin/peeks", headers=auth(PLAYER))).status == 403
    assert (await web.get(f"/api/admin/peeks/{ids[0]}", headers=auth(PLAYER))).status == 403
    bad_sig = signed.sign(admin_peeks._purpose(ids[0]), TEST_TOKEN, PLAYER, 600)
    assert (await web.get(f"/media/peek-src/{bad_sig}/{ids[0]}/video.mp4")).status == 404
    assert (await web.get(f"/media/peek-src/forged/{ids[0]}/video.mp4")).status == 404
    adm_sig = signed.sign(admin_peeks._purpose(ids[0]), TEST_TOKEN, ADMIN, 600)
    # Signature bound to ids[0] must not work for ids[1]
    assert (await web.get(f"/media/peek-src/{adm_sig}/{ids[1]}/peek.webp")).status == 404
    assert (await web.get(f"/media/peek-src/{adm_sig}/{ids[0]}/other.bin")).status == 404
    assert (await web.get(f"/media/peek-src/{adm_sig}/{ids[0]}/video.mp4")).status == 404


async def test_list_peeks_filters_and_counts(
    web: TestClient, sessionmaker: async_sessionmaker, peeks_dir: Path
) -> None:
    ids = await _seed_videos(sessionmaker, peeks_dir)
    r = await web.get("/api/admin/peeks", headers=auth(ADMIN))
    body = await r.json()
    assert r.status == 200
    assert body["counts"] == {"total": 5, "manual": 1, "auto": 1, "missing": 2, "off": 1}
    assert body["ids"] == list(reversed(ids))
    assert (await (await web.get("/api/admin/peeks?filter=manual", headers=auth(ADMIN))).json())[
        "ids"
    ] == [ids[1]]
    assert (await (await web.get("/api/admin/peeks?filter=auto", headers=auth(ADMIN))).json())[
        "ids"
    ] == [ids[0]]
    assert (await (await web.get("/api/admin/peeks?filter=off", headers=auth(ADMIN))).json())[
        "ids"
    ] == [ids[2]]
    assert set(
        (await (await web.get("/api/admin/peeks?filter=missing", headers=auth(ADMIN))).json())[
            "ids"
        ]
    ) == {ids[3], ids[4]}
    assert (await web.get("/api/admin/peeks?filter=nope", headers=auth(ADMIN))).status == 400


async def test_prepare_cut_media_and_actions_end_to_end(
    web: TestClient,
    sessionmaker: async_sessionmaker,
    peeks_dir: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    ids = await _seed_videos(sessionmaker, peeks_dir)
    lid = ids[0]

    async def fake_dl(_bot, _fid: str, dest: Path) -> None:
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_bytes(b"0123456789fake-mp4")

    monkeypatch.setattr(peek_cache, "_download_to", fake_dl)
    monkeypatch.setattr(
        peek_queue, "resolve_source", AsyncMock(return_value=peek_queue.Source("fid1", 100))
    )
    monkeypatch.setattr(peek_cut, "length", AsyncMock(return_value=20.0))
    monkeypatch.setattr(peek_cut, "filmstrip", AsyncMock(return_value=b"\xff\xd8strip"))
    monkeypatch.setattr(
        peek_cut,
        "segment",
        AsyncMock(return_value=[Image.new("RGB", (160, 160), (20, 40, 60))] * 15),
    )

    # 1. The first answer comes at once, the video and its strip later; Range & no-store
    first = await (await web.get(f"/api/admin/peeks/{lid}", headers=auth(ADMIN))).json()
    assert first["preparing"] is True and first["video_url"] is None
    item = await settled(web, lid)
    assert item["duration"] == 20.0 and item["video_url"] and item["strip_url"]
    vresp = await web.get(item["video_url"], headers={"Range": "bytes=0-3"})
    assert vresp.status == 206 and await vresp.read() == b"0123"
    assert vresp.headers["Cache-Control"] == "no-store"
    sresp = await web.get(item["strip_url"])
    assert sresp.status == 200 and await sresp.read() == b"\xff\xd8strip"

    # 2. The next look finds it on the disk (no redownload, nothing to wait for)
    dl_spy = AsyncMock()
    monkeypatch.setattr(peek_cache, "_download_to", dl_spy)
    again = await (await web.get(f"/api/admin/peeks/{lid}", headers=auth(ADMIN))).json()
    assert again["preparing"] is False and again["duration"] == 20.0 and dl_spy.await_count == 0

    # 3. POST /cut splices 2 segments with custom blur, marks manual, removes old token
    old_file = file_of(peeks_dir, "A" * 22)
    assert old_file.exists()
    cut_resp = await web.post(
        f"/api/admin/peeks/{lid}/cut",
        json={"clips": [{"start": 1.0, "end": 2.5}, {"start": 10.0, "end": 11.5}], "blur": 4.5},
        headers=auth(ADMIN),
    )
    assert cut_resp.status == 200 and await cut_resp.json() == {"cutting": True}
    cut = await settled(web, lid)
    assert cut["cut_error"] == "" and cut["manual"] is True and cut["blur"] == 4.5
    assert cut["frames"] == 30 and "/media/peek-src/" in cut["peek_url"]
    assert cut["counts"]["manual"] == 2 and not old_file.exists()
    # Editor peek_url serves custom WebP even when video_peek_enabled is OFF
    async with sessionmaker() as session:
        await Uow(session).settings.set(SWITCH, "0")
        await session.commit()
    served = await web.get(cut["peek_url"])
    assert served.status == 200 and served.headers["Content-Type"] == "image/webp"
    # Opening a pending video does NOT create a VideoPeek row (stays eligible for peek_queue)
    monkeypatch.setattr(peek_queue, "resolve_source", AsyncMock(return_value=None))
    assert (await settled(web, ids[3]))["state"] == "pending"
    async with sessionmaker() as session:
        assert await Uow(session).peeks.get(ids[3]) is None

    # 4. «auto» cuts the automatic piece at once; the manual one stays until it is made
    auto_r = await _act(web, lid, "auto")
    assert auto_r.status == 200 and await auto_r.json() == {"cutting": True}
    auto = await settled(web, lid)
    assert (auto["state"], auto["manual"], auto["clips"], auto["frames"]) == (
        "ready",
        False,
        [],
        24,
    )
    assert auto["blur"] == peek_cut.BLUR and auto["cut_error"] == ""
    # 5. «off» takes the piece away, file and all; a new automatic one brings it back
    assert (await _act(web, lid, "off")).status == 200
    off = await settled(web, lid)
    assert off["state"] == "off" and off["peek_url"] is None
    assert [p.stem for p in peeks_dir.glob("*.webp")] == ["B" * 22]
    await _act(web, lid, "auto")
    assert (await settled(web, lid))["state"] == "ready"
    assert (await _act(web, lid, "bad")).status == 400


async def _act(web: TestClient, link_id: int, action: object):
    path = f"/api/admin/peeks/{link_id}/action"
    return await web.post(path, json={"action": action}, headers=auth(ADMIN))


async def test_prepare_error_branches_and_validation(
    web: TestClient,
    sessionmaker: async_sessionmaker,
    peeks_dir: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    ids = await _seed_videos(sessionmaker, peeks_dir)
    # Missing link id -> 400
    assert (await web.get("/api/admin/peeks/999999", headers=auth(ADMIN))).status == 400
    # External link -> clean Russian error, video_url None
    monkeypatch.setattr(peek_queue, "resolve_source", AsyncMock(return_value=None))
    r = await settled(web, ids[4])
    assert r["video_url"] is None and r["error"]
    # Too big -> clean error
    monkeypatch.setattr(
        peek_queue, "resolve_source", AsyncMock(return_value=peek_queue.Source("f", 999_999_999))
    )
    assert "лимит" in (await settled(web, ids[3]))["error"]
    # TelegramBadRequest too big
    monkeypatch.setattr(
        peek_queue, "resolve_source", AsyncMock(return_value=peek_queue.Source("f", 10))
    )
    monkeypatch.setattr(
        peek_cache,
        "_download_to",
        AsyncMock(side_effect=TelegramBadRequest(GetFile(file_id="f"), "file is too big")),
    )
    assert "большое" in (await settled(web, ids[3]))["error"]
    # TelegramAPIError on resolve_source
    monkeypatch.setattr(
        peek_queue,
        "resolve_source",
        AsyncMock(side_effect=TelegramAPIError(GetFile(file_id="f"), "boom")),
    )
    assert "Telegram" in (await settled(web, ids[3]))["error"]
    # Invalid cut body & non-string action
    assert (
        await web.post(f"/api/admin/peeks/{ids[0]}/cut", json={"blur": 1}, headers=auth(ADMIN))
    ).status == 400
    assert (
        await web.post(f"/api/admin/peeks/{ids[0]}/action", json={"action": 1}, headers=auth(ADMIN))
    ).status == 400
    # Cut when prepare fails -> the reason
    monkeypatch.setattr(peek_queue, "resolve_source", AsyncMock(return_value=None))
    assert "нет видео" in await _cut_error(web, ids[4])
    # CutError during length and cut_clips: the piece the players see stays as it was
    monkeypatch.setattr(
        peek_queue, "resolve_source", AsyncMock(return_value=peek_queue.Source("f", 10))
    )

    async def fake_dl(_bot, _fid: str, dest: Path) -> None:
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_bytes(b"x")

    monkeypatch.setattr(peek_cache, "_download_to", fake_dl)
    monkeypatch.setattr(peek_cut, "length", AsyncMock(side_effect=peek_cut.CutError("corrupt")))
    assert (await settled(web, ids[3]))["video_url"] is None
    monkeypatch.setattr(peek_cut, "length", AsyncMock(return_value=10.0))
    monkeypatch.setattr(peek_cut, "filmstrip", AsyncMock(return_value=b"jpg"))
    monkeypatch.setattr(peek_cut, "cut_clips", AsyncMock(side_effect=peek_cut.CutError("fail")))
    assert "fail" in await _cut_error(web, ids[1])
    assert (await settled(web, ids[1]))["frames"] == 40 and file_of(peeks_dir, "B" * 22).exists()
    # past the end of the video, and an unexpected failure
    assert "длительность" in await _cut_error(web, ids[1], 11)
    monkeypatch.setattr(peek_cut, "cut_clips", AsyncMock(side_effect=RuntimeError("bug")))
    assert await _cut_error(web, ids[1]) == "Не удалось нарезать превью."
    # hidden after a failed cut: the old reason is not told as if hiding had failed
    assert (await _act(web, ids[1], "off")).status == 200
    hidden = await settled(web, ids[1])
    assert (hidden["state"], hidden["cut_error"]) == ("off", "")


async def _cut_error(web: TestClient, link_id: int, end: float = 2) -> str:
    body = {"clips": [{"start": 0, "end": end}], "blur": 3.0}
    r = await web.post(f"/api/admin/peeks/{link_id}/cut", json=body, headers=auth(ADMIN))
    assert r.status == 200
    return (await settled(web, link_id))["cut_error"]
