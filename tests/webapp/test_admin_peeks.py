"""Mini App video preview editor API (/api/admin/peeks* and /media/peek-src/*)."""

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

    # 1. GET prepares video + strip and serves them with Range & no-store
    r = await web.get(f"/api/admin/peeks/{lid}", headers=auth(ADMIN))
    item = await r.json()
    assert r.status == 200 and item["duration"] == 20.0 and item["video_url"] and item["strip_url"]
    vresp = await web.get(item["video_url"], headers={"Range": "bytes=0-3"})
    assert vresp.status == 206 and await vresp.read() == b"0123"
    assert vresp.headers["Cache-Control"] == "no-store"
    sresp = await web.get(item["strip_url"])
    assert sresp.status == 200 and await sresp.read() == b"\xff\xd8strip"

    # 2. Second GET hits cache (no redownload)
    dl_spy = AsyncMock()
    monkeypatch.setattr(peek_cache, "_download_to", dl_spy)
    assert (await web.get(f"/api/admin/peeks/{lid}", headers=auth(ADMIN))).status == 200
    assert dl_spy.await_count == 0

    # 3. POST /cut splices 2 segments with custom blur, marks manual, removes old token
    old_file = file_of(peeks_dir, "A" * 22)
    assert old_file.exists()
    cut_resp = await web.post(
        f"/api/admin/peeks/{lid}/cut",
        json={"clips": [{"start": 1.0, "end": 2.5}, {"start": 10.0, "end": 11.5}], "blur": 1.5},
        headers=auth(ADMIN),
    )
    cut = await cut_resp.json()
    assert cut_resp.status == 200 and cut["manual"] is True and cut["blur"] == 1.5
    assert cut["frames"] == 30 and "/media/peek-src/" in cut["peek_url"]
    assert not old_file.exists()
    # Editor peek_url serves custom WebP even when video_peek_enabled is OFF
    async with sessionmaker() as session:
        await Uow(session).settings.set(SWITCH, "0")
        await session.commit()
    served = await web.get(cut["peek_url"])
    assert served.status == 200 and served.headers["Content-Type"] == "image/webp"
    # Opening a pending video does NOT create a VideoPeek row (stays eligible for peek_queue)
    monkeypatch.setattr(peek_queue, "resolve_source", AsyncMock(return_value=None))
    pend = await web.get(f"/api/admin/peeks/{ids[3]}", headers=auth(ADMIN))
    assert pend.status == 200 and (await pend.json())["state"] == "pending"
    async with sessionmaker() as session:
        assert await Uow(session).peeks.get(ids[3]) is None

    # 4. Actions: off and auto
    off_r = await web.post(
        f"/api/admin/peeks/{lid}/action", json={"action": "off"}, headers=auth(ADMIN)
    )
    assert off_r.status == 200 and (await off_r.json())["state"] == "off"
    auto_r = await web.post(
        f"/api/admin/peeks/{lid}/action", json={"action": "auto"}, headers=auth(ADMIN)
    )
    assert auto_r.status == 200 and (await auto_r.json())["state"] == "pending"
    assert (
        await web.post(
            f"/api/admin/peeks/{lid}/action", json={"action": "bad"}, headers=auth(ADMIN)
        )
    ).status == 400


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
    r = await web.get(f"/api/admin/peeks/{ids[4]}", headers=auth(ADMIN))
    assert r.status == 200 and (await r.json())["video_url"] is None and (await r.json())["error"]
    # Too big -> clean error
    monkeypatch.setattr(
        peek_queue, "resolve_source", AsyncMock(return_value=peek_queue.Source("f", 999_999_999))
    )
    r2 = await web.get(f"/api/admin/peeks/{ids[3]}", headers=auth(ADMIN))
    assert r2.status == 200 and "лимит" in (await r2.json())["error"]
    # TelegramBadRequest too big
    monkeypatch.setattr(
        peek_queue, "resolve_source", AsyncMock(return_value=peek_queue.Source("f", 10))
    )
    monkeypatch.setattr(
        peek_cache,
        "_download_to",
        AsyncMock(side_effect=TelegramBadRequest(GetFile(file_id="f"), "file is too big")),
    )
    r3 = await web.get(f"/api/admin/peeks/{ids[3]}", headers=auth(ADMIN))
    assert r3.status == 200 and "большое" in (await r3.json())["error"]
    # TelegramAPIError on resolve_source
    monkeypatch.setattr(
        peek_queue,
        "resolve_source",
        AsyncMock(side_effect=TelegramAPIError(GetFile(file_id="f"), "boom")),
    )
    r4 = await web.get(f"/api/admin/peeks/{ids[3]}", headers=auth(ADMIN))
    assert r4.status == 200 and "Telegram" in (await r4.json())["error"]
    # Invalid cut body & non-string action
    assert (
        await web.post(f"/api/admin/peeks/{ids[0]}/cut", json={"blur": 1}, headers=auth(ADMIN))
    ).status == 400
    assert (
        await web.post(f"/api/admin/peeks/{ids[0]}/action", json={"action": 1}, headers=auth(ADMIN))
    ).status == 400
    # Cut when prepare fails -> 400 Notice
    monkeypatch.setattr(peek_queue, "resolve_source", AsyncMock(return_value=None))
    assert (
        await web.post(
            f"/api/admin/peeks/{ids[4]}/cut",
            json={"clips": [{"start": 0, "end": 1}]},
            headers=auth(ADMIN),
        )
    ).status == 400
    # CutError during length and cut_clips
    monkeypatch.setattr(
        peek_queue, "resolve_source", AsyncMock(return_value=peek_queue.Source("f", 10))
    )
    monkeypatch.setattr(
        peek_cache,
        "_download_to",
        AsyncMock(
            side_effect=lambda _b, _f, d: (
                d.parent.mkdir(parents=True, exist_ok=True),
                d.write_bytes(b"x"),
            )
        ),
    )
    monkeypatch.setattr(peek_cut, "length", AsyncMock(side_effect=peek_cut.CutError("corrupt")))
    assert (await (await web.get(f"/api/admin/peeks/{ids[3]}", headers=auth(ADMIN))).json())[
        "video_url"
    ] is None
    monkeypatch.setattr(peek_cut, "length", AsyncMock(return_value=10.0))
    monkeypatch.setattr(peek_cut, "filmstrip", AsyncMock(return_value=b"jpg"))
    monkeypatch.setattr(peek_cut, "cut_clips", AsyncMock(side_effect=peek_cut.CutError("fail")))
    assert (
        await web.post(
            f"/api/admin/peeks/{ids[3]}/cut",
            json={"clips": [{"start": 0, "end": 2}], "blur": 2.0},
            headers=auth(ADMIN),
        )
    ).status == 400
