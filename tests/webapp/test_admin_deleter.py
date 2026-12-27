"""Webapp tests for /api/admin/deleter*, backup secret stripping, and mass-delete alert."""

import json
import sqlite3
from contextlib import closing
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest
from aiohttp.test_utils import TestClient
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
from telethon.errors import SessionPasswordNeededError

from shop_bot.config import Settings
from shop_bot.db.models.admins import Admin
from shop_bot.db.models.shop import User
from shop_bot.db.models.videos import VideoLink
from shop_bot.db.session import make_sessionmaker
from shop_bot.repos.settings import SettingsRepo
from shop_bot.repos.uow import Uow
from shop_bot.services import backup, secret_box, video_delete
from shop_bot.services.channel_deleter import ChannelDeleter
from shop_bot.services.channel_deleter_types import (
    ACCOUNT_KEY,
    BAD_SESSION,
    SESSION_KEY,
    RightsStatus,
)
from shop_bot.services.channel_posts import CHANNEL_KEY
from shop_bot.services.errors import Notice
from shop_bot.webapp import web_session
from shop_bot.webapp.keys import BOT, CHANNEL_DELETER, DELETER_AUTH
from tests.handlers.harness import TEST_TOKEN, RecordingSession
from tests.journal_rows import journal
from tests.webapp.conftest import ADMIN, PLAYER, auth

HELPER = 9002


@pytest.fixture(autouse=True)
def no_network_warm(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(ChannelDeleter, "warm", AsyncMock())
    video_delete._delete_times.clear()
    video_delete._last_alert.clear()


@pytest.fixture
def config(tmp_path: Path) -> Settings:
    return Settings(
        bot_token=TEST_TOKEN,
        webapp_url="https://games.test",
        admin_ids=(ADMIN,),
        peeks_dir=tmp_path / "peeks",
        tg_api_id=12345,
        tg_api_hash="hash",
        deleter_secret_key="test-box-key",  # noqa: S106 - fake test value
    )


def _fake_auth_client(*, with_2fa: bool = False):
    me = SimpleNamespace(id=555, username="del_acc", first_name="Del", last_name="", bot=False)
    side = [SessionPasswordNeededError(None), None] if with_2fa else None
    return SimpleNamespace(
        session=SimpleNamespace(save=lambda: "saved-session-str"),
        connect=AsyncMock(),
        disconnect=AsyncMock(),
        send_code_request=AsyncMock(return_value=SimpleNamespace(phone_code_hash="ph")),
        sign_in=AsyncMock(side_effect=side),
        get_me=AsyncMock(return_value=me),
    )


async def test_non_main_admin_and_player_permissions(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    async with sessionmaker() as session:
        session.add(User(id=HELPER, first_name="Helper"))
        session.add(Admin(user_id=HELPER, added_by=ADMIN))
        await session.commit()

    assert (await web.get("/api/admin/deleter", headers=auth(PLAYER))).status == 403
    r = await web.get("/api/admin/deleter", headers=auth(HELPER))
    assert r.status == 200 and await r.json() == {"main_admin": False}

    for method, path, body in (
        ("POST", "/api/admin/deleter/start", {"phone": "+79991234567"}),
        ("POST", "/api/admin/deleter/verify", {"code": "12345"}),
        ("POST", "/api/admin/deleter/password", {"password": "pw"}),
        ("POST", "/api/admin/deleter/cancel", {}),
        ("POST", "/api/admin/deleter/check", {}),
        ("DELETE", "/api/admin/deleter", {}),
    ):
        resp = await web.request(method, path, json=body, headers=auth(HELPER))
        assert resp.status == 400 and "главный админ" in (await resp.json())["message"]


async def test_full_api_flow_2fa_resume_check_and_disconnect(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    async with sessionmaker() as session:
        await SettingsRepo(session).set(CHANNEL_KEY, "-100111")
        await session.commit()

    fake_client = _fake_auth_client(with_2fa=True)
    web.app[DELETER_AUTH]._factory = lambda *_: fake_client
    web.app[CHANNEL_DELETER].check_rights = AsyncMock(
        return_value=RightsStatus(True, "ok", "Права есть")
    )

    async def _locked_logout() -> None:
        assert web.app[DELETER_AUTH]._lock.locked()
        await web.app[CHANNEL_DELETER].clear_session()

    web.app[CHANNEL_DELETER].disconnect_and_logout = AsyncMock(side_effect=_locked_logout)

    init = await (await web.get("/api/admin/deleter", headers=auth(ADMIN))).json()
    assert init["main_admin"] is True and init["api_ready"] is True and init["source"] == "none"

    s = await (
        await web.post(
            "/api/admin/deleter/start", json={"phone": "+79991234567"}, headers=auth(ADMIN)
        )
    ).json()
    assert s["step"] == "code" and s["phone_mask"] == "+7 •••• 4567"

    resumed = await (await web.get("/api/admin/deleter", headers=auth(ADMIN))).json()
    assert resumed["pending"]["step"] == "code"

    v = await (
        await web.post("/api/admin/deleter/verify", json={"code": "12345"}, headers=auth(ADMIN))
    ).json()
    assert v["connected"] is False and v["step"] == "password"

    p = await (
        await web.post("/api/admin/deleter/password", json={"password": "pw"}, headers=auth(ADMIN))
    ).json()
    assert p["connected"] is True and p["account"]["tg_user_id"] == 555

    # Check rights persists new error status
    web.app[CHANNEL_DELETER].check_rights = AsyncMock(
        return_value=RightsStatus(False, "no_rights", "Нет прав")
    )
    chk = await (await web.post("/api/admin/deleter/check", json={}, headers=auth(ADMIN))).json()
    assert chk["channel_status"]["code"] == "no_rights"
    assert chk["account"]["last_error"] == "Нет прав"

    # Disconnect clears DB and logs journal
    disc = await (await web.delete("/api/admin/deleter", headers=auth(ADMIN))).json()
    assert disc == {"ok": True, "source": "none"}
    async with sessionmaker() as session:
        assert await SettingsRepo(session).get(SESSION_KEY) == ""
        assert await SettingsRepo(session).get(ACCOUNT_KEY) == ""
    actions = [a for _, a, _, _, _ in await journal(sessionmaker)]
    assert "deleter_connect" in actions and "deleter_disconnect" in actions

    # Cancel endpoint
    c = await web.post("/api/admin/deleter/cancel", json={}, headers=auth(ADMIN))
    assert c.status == 200 and await c.json() == {"ok": True}


async def test_decrypt_error_exposed_in_get_status(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    other_cfg = Settings(bot_token=TEST_TOKEN, tg_api_hash="different-hash")
    bad_tok = secret_box.encrypt("old", secret_box.derive_key(other_cfg))
    async with sessionmaker() as session:
        await SettingsRepo(session).set(SESSION_KEY, bad_tok)
        await session.commit()
    await web.app[CHANNEL_DELETER].load_from_db(sessionmaker)

    body = await (await web.get("/api/admin/deleter", headers=auth(ADMIN))).json()
    assert body["source"] == "none"
    assert body["channel_status"]["ok"] is False
    assert body["channel_status"]["code"] == "bad_session"


async def test_bad_session_delete_persists_last_error_and_mass_delete_alerts(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    async with sessionmaker() as session:
        uow = Uow(session)
        session.add(User(id=HELPER, first_name="Helper"))
        session.add(Admin(user_id=HELPER, added_by=ADMIN))
        await uow.settings.set(CHANNEL_KEY, "-100111")
        links = [
            VideoLink(url=f"https://t.me/c/111/{i}", channel_role="regular", active=True)
            for i in range(1, 13)
        ]
        session.add_all(links)
        await uow.settings.set(
            ACCOUNT_KEY,
            '{"tg_user_id":555,"username":"u","name":"n","phone_mask":"+7 •••• 1",'
            '"connected_at":"2026-12-28T00:00:00Z","last_error":""}',
        )
        await uow.commit()
        ids = [ln.id for ln in links]

    await web.app[CHANNEL_DELETER].set_session("db-sess")
    web.app[CHANNEL_DELETER].delete_posts = AsyncMock(
        side_effect=Notice(
            "Сессия Telegram для удаления недействительна. Авторизуй аккаунт заново."
        )
    )
    r = await web.delete(f"/api/admin/peeks/{ids[0]}", headers=auth(ADMIN))
    assert r.status == 400
    async with sessionmaker() as session:
        acc = json.loads(await SettingsRepo(session).get(ACCOUNT_KEY))
    assert "недействительна" in acc["last_error"]
    assert acc["channel_status"]["code"] == "bad_session"

    # Non-main admin deletes 12 videos -> 1 alert sent on 11th, suppressed on 12th
    web.app[CHANNEL_DELETER].delete_posts = AsyncMock(return_value=1)
    for lid in ids:
        ok = await web.delete(f"/api/admin/peeks/{lid}", headers=auth(HELPER))
        assert ok.status == 200
    bot_session = web.app[BOT].session
    assert isinstance(bot_session, RecordingSession)
    alerts = [
        c
        for c in bot_session.calls
        if type(c).__name__ == "SendMessage" and c.chat_id == ADMIN and "удалил" in c.text
    ]
    assert len(alerts) == 1 and str(HELPER) in alerts[0].text


async def test_backup_restore_strips_session_and_hides_stale_status(
    web: TestClient, sessionmaker: async_sessionmaker, tmp_path: Path
) -> None:
    async with sessionmaker() as session:
        await SettingsRepo(session).set(SESSION_KEY, "v1:enc")
        await SettingsRepo(session).set(
            ACCOUNT_KEY, '{"tg_user_id":5,"channel_status":{"ok":true}}'
        )
        await session.commit()
    src = Path(sessionmaker.kw["bind"].url.database)
    dst = tmp_path / "restored.db"
    dst.write_bytes(backup._snapshot(src))
    with closing(sqlite3.connect(dst)) as conn:
        assert (
            conn.execute("SELECT value FROM settings WHERE key=?", (SESSION_KEY,)).fetchone()
            is None
        )
    eng = create_async_engine(f"sqlite+aiosqlite:///{dst}")
    try:
        await web.app[CHANNEL_DELETER].load_from_db(make_sessionmaker(eng))
    finally:
        await eng.dispose()
    body = await (await web.get("/api/admin/deleter", headers=auth(ADMIN))).json()
    assert body["source"] == "none" and body["channel_status"] is None


async def test_on_site_403_max_len_400_and_generation_guard(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    async with sessionmaker() as session:
        await Uow(session).web_chat.ensure(ADMIN)
        await session.commit()
    dcs = {"Authorization": f"dcs {web_session.issue(TEST_TOKEN, ADMIN, 300, 1)}"}
    assert (await web.get("/api/admin/deleter", headers=dcs)).status == 403
    for path, body in (
        ("/api/admin/deleter/start", {"phone": "+" + "1" * 65}),
        ("/api/admin/deleter/verify", {"code": "1" * 33}),
        ("/api/admin/deleter/password", {"password": "x" * 257}),
    ):
        assert (await web.post(path, json=body, headers=auth(ADMIN))).status == 400

    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.settings.set(CHANNEL_KEY, "-100111")
        link = VideoLink(url="https://t.me/c/111/99", channel_role="regular", active=True)
        session.add(link)
        await uow.settings.set(ACCOUNT_KEY, '{"tg_user_id":555,"last_error":""}')
        await uow.commit()
        lid = link.id
    await web.app[CHANNEL_DELETER].set_session("old-sess")

    async def reconnect_then_fail(_posts):
        await web.app[CHANNEL_DELETER].set_session("new-sess")
        raise Notice(BAD_SESSION)

    web.app[CHANNEL_DELETER].delete_posts = AsyncMock(side_effect=reconnect_then_fail)
    assert (await web.delete(f"/api/admin/peeks/{lid}", headers=auth(ADMIN))).status == 400
    async with sessionmaker() as session:
        acc = json.loads(await SettingsRepo(session).get(ACCOUNT_KEY))
    assert acc["last_error"] == ""
