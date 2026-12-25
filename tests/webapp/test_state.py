import asyncio
from datetime import datetime

import pytest
from aiohttp.test_utils import TestClient
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.repos import settings
from shop_bot.repos.uow import Uow
from shop_bot.services.games.new_game import SWITCH
from shop_bot.webapp import api
from tests.sapper_on import sapper_on
from tests.webapp.conftest import LINKS, PLAYER, auth, open_game


async def _state(web: TestClient, user_id: int = PLAYER) -> dict:
    resp = await web.get("/api/state", headers=auth(user_id))
    assert resp.status == 200
    return await resp.json()


async def test_api_needs_valid_init_data(web: TestClient) -> None:
    for headers in ({}, {"Authorization": "tma garbage"}, {"Authorization": "Bearer x"}):
        for path in ("/api/state", "/api/plays/last"):
            resp = await web.get(path, headers=headers)
            assert resp.status == 401
            assert (await resp.json())["error"] == "unauthorized"
    for path in ("/api/play", "/api/tries/buy", "/api/reminder"):
        assert (await web.post(path, json={})).status == 401


async def test_state_shape_and_chances(web: TestClient, sessionmaker: async_sessionmaker) -> None:
    await open_game(sessionmaker, tries=4)
    body = await _state(web)
    assert set(body) == {
        "games",
        "tries",
        "reminder",
        "recent_wins",
        "admin",
        "lang",
        "offer",
        "reports",
        "events",
    }
    assert body["admin"] is False and body["lang"] == "ru" and body["offer"] is None
    assert body["reports"] is False and body["events"] is False
    assert body["recent_wins"] == []
    assert [g["kind"] for g in body["games"]] == ["wheel", "dice"]  # «Сапёр» has a switch
    game = next(g for g in body["games"] if g["kind"] == "wheel")
    assert game["free_available"] is True and 0 < game["free_resets_in"] <= 86400
    (tier,) = game["tiers"]
    first, second = tier["prizes"]
    assert (first["videos"], second["videos"]) == (1, 2)
    assert first["chance"] == 0.75 and second["chance"] == 0.25
    assert (first["name"], first["price_cents"], first["rarity"]) == ("1 видео", 100, 0)
    assert first["id"] and second["rarity"] == 3  # the larger of two, in the top bucket
    assert body["tries"] == {
        "balance": 4,
        "price_cents": 50,
        "price_stars": 25,
        "packs": [
            {"count": 1, "cents": 50, "stars": 25, "was_stars": 25, "wallet_stars": 25},
            {"count": 5, "cents": 230, "stars": 115, "was_stars": 125, "wallet_stars": 115},
            {"count": 10, "cents": 440, "stars": 220, "was_stars": 250, "wallet_stars": 220},
            {"count": 25, "cents": 1050, "stars": 525, "was_stars": 625, "wallet_stars": 525},
            {"count": 50, "cents": 2000, "stars": 1000, "was_stars": 1250, "wallet_stars": 1000},
            {"count": 100, "cents": 3600, "stars": 1800, "was_stars": 2500, "wallet_stars": 1800},
        ],
        "methods": [],  # this app has neither a Stars bot nor CryptoBot
    }
    assert body["reminder"] == {"on": True, "enabled": True}


async def test_every_game_shows_the_default_pool_with_rare_ten_videos_and_rare_tries(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    async with sessionmaker() as session:  # the seeded prizes, untouched
        uow = Uow(session)
        await uow.videos.add_links(LINKS)
        await sapper_on(uow)
        await uow.commit()
    body = await _state(web)
    assert [g["kind"] for g in body["games"]] == ["wheel", "dice", "mines"]
    wheel = body["games"][0]
    prizes = wheel["tiers"][0]["prizes"]
    assert [p["videos"] for p in prizes] == [0, 1, 1, 2, 2, 3, 5, 10, 0, 0]
    assert [p["tries"] for p in prizes][-3:] == [0, 1, 3]  # the newbies' scenarios play them
    assert [p["name"] for p in prizes][:2] == ["Пусто", "1 видео"]
    assert [round(p["chance"] * 100) for p in prizes] == [49, 22, 12, 6, 4, 3, 2, 1, 1, 1]
    for game in body["games"][1:]:  # dice and mines: the same prizes with the same chances
        assert game["tiers"] == wheel["tiers"], game["kind"]


async def test_the_next_free_try_is_counted_to_midnight(
    web: TestClient, sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    await open_game(sessionmaker)
    monkeypatch.setattr(api, "local_now", lambda _config: datetime(2026, 11, 6, 23, 30, 0))
    game = next(g for g in (await _state(web))["games"] if g["kind"] == "wheel")
    assert game["free_resets_in"] == 1800
    monkeypatch.setattr(api, "local_now", lambda _config: datetime(2026, 11, 7, 0, 0, 0))
    game = next(g for g in (await _state(web))["games"] if g["kind"] == "wheel")
    assert game["free_resets_in"] == 86400


async def test_prize_names_come_in_the_players_language(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    await open_game(sessionmaker, prizes=((10, 1), (0, 1)))
    async with sessionmaker() as session:
        uow = Uow(session)
        tier = await uow.games.main_tier()
        ten, _empty = await uow.games.prizes(tier.id)
        await uow.games.update_prize(
            ten.id, title="Джекпот", titles={"en": "Jackpot", "de": "Hauptpreis"}
        )
        user = await uow.users.get(PLAYER)
        assert user is not None
        user.lang = "de"
        await uow.commit()
    names = [p["name"] for p in (await _state(web))["games"][0]["tiers"][0]["prizes"]]
    assert names == ["Hauptpreis", "Leer"]
    async with sessionmaker() as session:
        user = await Uow(session).users.get(PLAYER)
        assert user is not None
        user.lang = "fr"  # no French name: English comes next, then the Russian one
        await session.commit()
    assert (await _state(web))["games"][0]["tiers"][0]["prizes"][0]["name"] == "Jackpot"


async def test_only_the_pool_is_offered_and_prizes_beyond_the_archive_are_hidden(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    """Every game offers the one pool: a game's old tier of its own is not offered."""
    game_id, tier_id = await open_game(sessionmaker, prizes=((1, 3), (2, 1), (40, 2)))
    async with sessionmaker() as session:
        uow = Uow(session)
        mines = await uow.games.game_by_kind("mines")
        assert mines is not None
        for game in (game_id, mines.id):
            old = await uow.games.add_tier(game, "Старый")
            await uow.games.add_prize(old.id, 2)
        await uow.commit()
    games = (await _state(web))["games"]
    for game in games:
        assert [t["id"] for t in game["tiers"]] == [tier_id], game["kind"]
    prizes = games[0]["tiers"][0]["prizes"]
    assert [p["videos"] for p in prizes] == [1, 2]  # 40 videos are more than the archive holds
    assert [round(p["chance"], 4) for p in prizes] == [0.75, 0.25]
    async with sessionmaker() as session:
        await Uow(session).games.update_tier(tier_id, enabled=False)
        await session.commit()
    assert all(g["tiers"] == [] for g in (await _state(web))["games"])  # the pool is off


async def test_a_tier_without_videos_to_win_is_not_offered(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    game_id, _ = await open_game(sessionmaker, prizes=((1, 1), (0, 5)), links=0)
    game = next(g for g in (await _state(web))["games"] if g["id"] == game_id)
    assert game["tiers"] == []


async def test_free_available_flips_after_the_free_play_and_comes_back(
    web: TestClient, sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    game_id, _ = await open_game(sessionmaker, prizes=((3, 1),))
    monkeypatch.setattr(api, "local_now", lambda _config: datetime(2026, 11, 6, 20, 0, 0))

    def wheel(state: dict) -> dict:
        return next(g for g in state["games"] if g["id"] == game_id)

    assert wheel(await _state(web))["free_available"] is True
    body = {"game_id": game_id, "tier_id": None, "request_id": "free-0001"}
    monkeypatch.setitem(settings.DEFAULTS, SWITCH, "1")
    assert (await web.post("/api/play", headers=auth(), json=body)).status == 200
    monkeypatch.setitem(settings.DEFAULTS, SWITCH, "0")  # `recent_wins` are the closed game's
    state = await _state(web)
    assert wheel(state)["free_available"] is False
    assert not any(g["free_available"] for g in state["games"])  # one try for all the games
    assert state["recent_wins"] == [{"who": "А***", "product_name": "3 видео"}]
    monkeypatch.setattr(api, "local_now", lambda _config: datetime(2026, 11, 7, 0, 1, 0))
    assert wheel(await _state(web))["free_available"] is True


async def test_a_new_telegram_user_is_registered_and_a_blocked_one_refused(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    resp = await web.get("/api/state", headers=auth(555))
    assert resp.status == 200
    async with sessionmaker() as session:
        user = await Uow(session).users.get(555)
        assert user is not None and user.source == "webapp"
        user.blocked = True
        await session.commit()
    assert (await web.get("/api/state", headers=auth(555))).status == 403


async def test_an_empty_prize_is_listed_as_empty_and_worth_nothing(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    game_id, _ = await open_game(sessionmaker, prizes=((0, 1), (2, 1)))
    game = next(g for g in (await _state(web))["games"] if g["id"] == game_id)
    empty, two = game["tiers"][0]["prizes"]
    assert (empty["videos"], empty["name"], empty["price_cents"]) == (0, "Пусто", 0)
    assert (two["videos"], two["name"], two["price_cents"]) == (2, "2 видео", 200)
    assert empty["rarity"] == 0 and two["rarity"] == 3


@pytest.mark.usefixtures("new_game_on")
async def test_a_new_players_first_requests_may_come_together(web: TestClient) -> None:
    paths = ("/api/state", "/api/wallet/history", "/api/plays/last")
    answers = await asyncio.gather(*(web.get(path, headers=auth(777_001)) for path in paths))
    assert [a.status for a in answers] == [200, 200, 200]
