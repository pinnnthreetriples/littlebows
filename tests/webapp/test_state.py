from aiohttp.test_utils import TestClient
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.repos.uow import Uow
from tests.webapp.conftest import auth, open_game


async def _state(web: TestClient) -> dict:
    resp = await web.get("/api/state", headers=auth())
    assert resp.status == 200
    return await resp.json()


async def test_api_needs_valid_init_data(web: TestClient) -> None:
    for headers in ({}, {"Authorization": "tma garbage"}, {"Authorization": "Bearer x"}):
        for path in ("/api/state", "/api/plays/last"):
            resp = await web.get(path, headers=headers)
            assert resp.status == 401
            assert (await resp.json())["error"] == "unauthorized"
    assert (await web.post("/api/play", json={})).status == 401


async def test_state_shape_and_chances(web: TestClient, sessionmaker: async_sessionmaker) -> None:
    await open_game(sessionmaker, free_videos=3)
    body = await _state(web)
    assert body["wallet_cents"] == 1000
    assert body["star_usd_cents"] == 1.3
    assert body["recent_wins"] == []
    (game,) = body["games"]  # dice and mines stay off
    assert game["kind"] == "wheel" and game["free_available"] is True
    assert game["free_prize"] == {"videos": 3, "name": "3 видео", "price_cents": 300}
    assert [t["level"] for t in game["tiers"]] == [1]  # Серебро и Золото без призов не предлагаются
    bronze = game["tiers"][0]
    assert (bronze["title"], bronze["price_cents"]) == ("Бронза", 100)
    first, second = bronze["prizes"]
    assert (first["videos"], second["videos"]) == (1, 2)
    assert first["chance"] == 0.75 and second["chance"] == 0.25
    assert sum(p["chance"] for p in bronze["prizes"]) == 1
    assert (first["name"], first["price_cents"], first["rarity"]) == ("1 видео", 100, 0)
    assert second["rarity"] == 3  # the dearer of two, in the top bucket


async def test_disabled_tiers_and_prizes_beyond_the_archive_are_hidden(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    _, tier_id = await open_game(sessionmaker, prizes=((1, 3), (2, 1), (40, 2)))
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.games.add_prize(tier_id + 1, 2)
        await uow.games.add_prize(tier_id + 2, 2)
        await uow.games.update_tier(tier_id + 2, enabled=False)
        await uow.commit()
    (game,) = (await _state(web))["games"]
    assert [t["level"] for t in game["tiers"]] == [1, 2]
    prizes = game["tiers"][0]["prizes"]
    assert [p["videos"] for p in prizes] == [1, 2]  # 40 videos are more than the archive holds
    assert [round(p["chance"], 4) for p in prizes] == [0.75, 0.25]


async def test_a_tier_without_videos_to_win_is_not_offered(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    await open_game(sessionmaker, prizes=((1, 1), (0, 5)), links=0)
    (game,) = (await _state(web))["games"]
    assert game["tiers"] == []


async def test_free_available_flips_after_the_free_play(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    game_id, _ = await open_game(sessionmaker, free_videos=3, prizes=())
    (game,) = (await _state(web))["games"]
    assert game["free_available"] is True
    body = {"game_id": game_id, "tier_id": None, "request_id": "free-0001"}
    assert (await web.post("/api/play", headers=auth(), json=body)).status == 200
    state = await _state(web)
    assert state["games"][0]["free_available"] is False
    assert state["recent_wins"] == [{"who": "А***", "product_name": "3 видео"}]


async def test_a_new_telegram_user_is_registered_and_a_blocked_one_refused(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    resp = await web.get("/api/state", headers=auth(555))
    assert resp.status == 200 and (await resp.json())["wallet_cents"] == 0
    async with sessionmaker() as session:
        user = await Uow(session).users.get(555)
        assert user is not None and user.source == "webapp"
        user.blocked = True
        await session.commit()
    assert (await web.get("/api/state", headers=auth(555))).status == 403


async def test_an_empty_prize_is_listed_as_empty_and_worth_nothing(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    await open_game(sessionmaker, prizes=((0, 1), (2, 1)))
    (game,) = (await _state(web))["games"]
    empty, two = game["tiers"][0]["prizes"]
    assert (empty["videos"], empty["name"], empty["price_cents"]) == (0, "Пусто", 0)
    assert (two["videos"], two["name"], two["price_cents"]) == (2, "2 видео", 200)
    assert empty["rarity"] == 0 and two["rarity"] == 3


async def test_a_free_prize_larger_than_the_archive_is_not_offered(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    await open_game(sessionmaker, free_videos=5, links=2)
    (game,) = (await _state(web))["games"]
    assert (game["free_available"], game["free_prize"]) == (False, None)
