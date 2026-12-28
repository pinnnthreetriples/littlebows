"""Mini App preview editor deletion API: DELETE /api/admin/peeks/{link_id}."""

from datetime import UTC, datetime
from pathlib import Path
from unittest.mock import AsyncMock

import pytest
from aiohttp.test_utils import TestClient
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.admins import Admin
from shop_bot.db.models.games import Game, GamePlay
from shop_bot.db.models.scenarios import NewbieChest
from shop_bot.db.models.shop import Order, User
from shop_bot.db.models.video_delivery import VideoDelivery
from shop_bot.db.models.video_peek import VideoPeek
from shop_bot.db.models.video_starter import VideoStarterSlot
from shop_bot.db.models.videos import VideoAlias, VideoIssue, VideoLink
from shop_bot.repos.uow import Uow
from shop_bot.repos.video_starter import COUNT, ENABLED
from shop_bot.services.channel_deleter import ChannelDeleter
from shop_bot.services.channel_posts import CHANNEL_KEY, PREMIUM_CHANNEL
from shop_bot.services.errors import Notice
from shop_bot.services.games.peek import file_of
from shop_bot.services.peek_cache import cache_root
from shop_bot.webapp.keys import CHANNEL_DELETER, PEEK_JOBS
from tests.handlers.harness import TEST_TOKEN
from tests.journal_rows import journal
from tests.webapp.conftest import ADMIN, PLAYER, auth

HELPER = 9002
MAIN_CH = "-100111"
STARTER_CH = "-100222"
PREMIUM_CH = "-100333"
NOW = datetime(2026, 12, 28, 12, 0, tzinfo=UTC).replace(tzinfo=None)


@pytest.fixture(autouse=True)
def no_network_warm(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(ChannelDeleter, "warm", AsyncMock())


@pytest.fixture
def config(tmp_path: Path) -> Settings:
    return Settings(
        bot_token=TEST_TOKEN,
        webapp_url="https://games.test",
        admin_ids=frozenset({ADMIN}),
        peeks_dir=tmp_path / "peeks",
        tg_api_id=12345,
        tg_api_hash="hash",
        tg_user_session="session",
    )


@pytest.fixture
def peeks_dir(config: Settings) -> Path:
    return config.peeks_dir


def _mock_deleter(web: TestClient, *, side_effect=None) -> AsyncMock:
    mock = AsyncMock(return_value=1, side_effect=side_effect)
    web.app[CHANNEL_DELETER].delete_posts = mock
    return mock


async def _seed(maker: async_sessionmaker, peeks_dir: Path, *, set_channels: bool = True):
    peeks_dir.mkdir(parents=True, exist_ok=True)
    async with maker() as session:
        uow = Uow(session)
        session.add(User(id=HELPER, first_name="Helper"))
        session.add(Admin(user_id=HELPER, added_by=ADMIN))
        if set_channels:
            await uow.settings.set(CHANNEL_KEY, MAIN_CH)
            await uow.settings.set("video_starter_channel", STARTER_CH)
            await uow.settings.set(PREMIUM_CHANNEL, PREMIUM_CH)
        reg = VideoLink(url="https://t.me/c/111/10", channel_role="regular", active=True)
        starter = VideoLink(url="https://t.me/c/222/20", channel_role="starter", active=True)
        prem = VideoLink(url="https://t.me/c/333/30", channel_role="premium", active=True)
        ext = VideoLink(url="https://mega.nz/ext", channel_role="regular", active=True)
        other = VideoLink(url="https://t.me/c/999/90", channel_role="regular", active=True)
        session.add_all([reg, starter, prem, ext, other])
        await session.flush()
        session.add(VideoAlias(url="https://t.me/c/111/11", link_id=reg.id, channel_id=MAIN_CH))
        tok = "Z" * 22
        file_of(peeks_dir, tok).write_bytes(b"RIFFwebp")
        session.add(VideoPeek(link_id=reg.id, state="ready", token=tok, manual=True))
        cached_mp4 = cache_root(peeks_dir) / f"{reg.id}.mp4"
        cached_mp4.parent.mkdir(parents=True, exist_ok=True)
        cached_mp4.write_bytes(b"mp4")
        session.add(VideoIssue(user_id=PLAYER, link_id=reg.id))
        await uow.commit()
        return {
            "reg": reg.id,
            "starter": starter.id,
            "prem": prem.id,
            "ext": ext.id,
            "other": other.id,
            "tok": tok,
            "mp4": cached_mp4,
        }


async def test_delete_main_channel_video_succeeds_for_any_admin(
    web: TestClient, sessionmaker: async_sessionmaker, peeks_dir: Path
) -> None:
    data = await _seed(sessionmaker, peeks_dir)
    deleter = _mock_deleter(web)

    assert (await web.delete(f"/api/admin/peeks/{data['reg']}", headers=auth(PLAYER))).status == 403
    r = await web.delete(f"/api/admin/peeks/{data['reg']}", headers=auth(HELPER))
    body = await r.json()
    assert r.status == 200
    assert body["deleted"] is True
    assert body["counts"]["total"] == 4
    assert body["counts"]["manual"] == 0
    assert sorted(deleter.await_args.args[0]) == [(-100111, 10), (-100111, 11)]

    assert not file_of(peeks_dir, data["tok"]).exists()
    assert not data["mp4"].exists()
    async with sessionmaker() as session:
        link = await session.get(VideoLink, data["reg"])
        assert link is not None and link.active is False
        assert await session.get(VideoPeek, data["reg"]) is None
        issue = await session.get(VideoIssue, 1)
        assert issue is not None and issue.link_id == data["reg"]
    rows = await journal(sessionmaker)
    assert [(a, t, aft) for _, a, t, _, aft in rows] == [
        ("video_delete", f"Видео №{data['reg']}", "удалено из канала и архива")
    ]
    assert (await web.get(f"/api/admin/peeks/{data['reg']}", headers=auth(ADMIN))).status == 400


async def test_can_delete_flag_in_get_peek(
    web: TestClient, sessionmaker: async_sessionmaker, peeks_dir: Path
) -> None:
    data = await _seed(sessionmaker, peeks_dir)
    assert (await (await web.get(f"/api/admin/peeks/{data['reg']}", headers=auth(ADMIN))).json())[
        "can_delete"
    ] is True
    for key in ("starter", "prem", "ext", "other"):
        body = await (await web.get(f"/api/admin/peeks/{data[key]}", headers=auth(ADMIN))).json()
        assert body["can_delete"] is False, key


async def test_delete_refuses_wrong_role_channel_and_unconfigured(
    web: TestClient, sessionmaker: async_sessionmaker, peeks_dir: Path, config: Settings
) -> None:
    data = await _seed(sessionmaker, peeks_dir)
    deleter = _mock_deleter(web)
    for key, msg in (
        ("starter", "основного канала"),
        ("prem", "основного канала"),
        ("ext", "не относится к основному"),
        ("other", "не относится к основному"),
    ):
        r = await web.delete(f"/api/admin/peeks/{data[key]}", headers=auth(ADMIN))
        assert r.status == 400
        assert msg in (await r.json())["message"]
    deleter.assert_not_awaited()

    web.app[CHANNEL_DELETER]._session = ""
    get_unconf = await (
        await web.get(f"/api/admin/peeks/{data['reg']}", headers=auth(ADMIN))
    ).json()
    assert get_unconf["can_delete"] is False
    r = await web.delete(f"/api/admin/peeks/{data['reg']}", headers=auth(ADMIN))
    assert r.status == 400
    assert "не настроен" in (await r.json())["message"]


async def test_delete_refuses_starter_slot_cutting_and_busy_flows(
    web: TestClient, sessionmaker: async_sessionmaker, peeks_dir: Path
) -> None:
    data = await _seed(sessionmaker, peeks_dir)
    deleter = _mock_deleter(web)

    # Cutting in progress
    web.app[PEEK_JOBS].cutting = lambda _lid: True
    r = await web.delete(f"/api/admin/peeks/{data['reg']}", headers=auth(ADMIN))
    assert r.status == 400 and "нарезается" in (await r.json())["message"]
    web.app[PEEK_JOBS].cutting = lambda _lid: False

    # Active starter slot
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.settings.set(ENABLED, "1")
        await uow.settings.set(COUNT, "1")
        session.add(VideoStarterSlot(position=0, link_id=data["reg"]))
        await uow.commit()
    r = await web.delete(f"/api/admin/peeks/{data['reg']}", headers=auth(ADMIN))
    assert r.status == 400 and "подборке новичков" in (await r.json())["message"]
    async with sessionmaker() as session:
        await session.delete(await session.get(VideoStarterSlot, 0))
        await session.commit()

    # Open newbie chest
    async with sessionmaker() as session:
        game = await session.get(Game, 1) or Game(id=1, kind="wheel", title="Колесо", enabled=True)
        if game.id not in (1,) or await session.get(Game, 1) is None:
            session.add(game)
        order = Order(
            user_id=PLAYER,
            product_name="V",
            price_cents=0,
            total_cents=0,
            status="pending",
            content="https://t.me/c/111/10",
            source="game",
        )
        session.add_all([game, order])
        await session.flush()
        play = GamePlay(
            user_id=PLAYER,
            game_id=game.id,
            free=False,
            source="bought",
            request_id="req-chest",
            order_id=order.id,
            held_at=NOW,
            created_at=NOW,
        )
        session.add(play)
        await session.flush()
        session.add_all(
            [
                VideoIssue(user_id=PLAYER, link_id=data["reg"], order_id=order.id),
                NewbieChest(play_id=play.id, user_id=PLAYER, outcome=None, created_at=NOW),
            ]
        )
        await session.commit()
        play_id, order_id = play.id, order.id
    r = await web.delete(f"/api/admin/peeks/{data['reg']}", headers=auth(ADMIN))
    assert r.status == 400 and "сундуках" in (await r.json())["message"]

    # Active delivery
    async with sessionmaker() as session:
        await session.delete(await session.get(NewbieChest, play_id))
        play = await session.get(GamePlay, play_id)
        play.deck_sold = 0
        order = await session.get(Order, order_id)
        order.status = "delivering"
        session.add(
            VideoDelivery(
                order_id=order_id,
                position=0,
                url="https://t.me/c/111/10",
                link_id=data["reg"],
                status="pending",
            )
        )
        await session.commit()
    r = await web.delete(f"/api/admin/peeks/{data['reg']}", headers=auth(ADMIN))
    assert r.status == 400 and "очереди доставки" in (await r.json())["message"]
    deleter.assert_not_awaited()


async def test_delete_restores_active_when_mtproto_fails(
    web: TestClient, sessionmaker: async_sessionmaker, peeks_dir: Path
) -> None:
    data = await _seed(sessionmaker, peeks_dir)
    _mock_deleter(web, side_effect=Notice("У аккаунта нет прав"))
    r = await web.delete(f"/api/admin/peeks/{data['reg']}", headers=auth(ADMIN))
    assert r.status == 400
    assert "нет прав" in (await r.json())["message"]

    assert file_of(peeks_dir, data["tok"]).exists()
    async with sessionmaker() as session:
        link = await session.get(VideoLink, data["reg"])
        assert link is not None and link.active is True
        assert await session.get(VideoPeek, data["reg"]) is not None
    assert await journal(sessionmaker) == []
