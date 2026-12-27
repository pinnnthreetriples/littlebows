"""The money of the games is the main admin's (services/main_only.py): the message about a
withdrawal has its buttons only for them, and the Mini App's editor takes a price, a discount over
50%, the gifts and the withdrawal's terms from them only."""

from typing import Any

import pytest
from aiogram import Bot
from aiohttp.test_utils import TestClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.admins import Admin
from shop_bot.db.models.content import Setting
from shop_bot.db.models.shop import User
from shop_bot.repos.uow import Uow
from shop_bot.services.games.pay_out import pay_out
from shop_bot.webapp.server import build_app
from tests.handlers.harness import TEST_TOKEN, RecordingSession
from tests.webapp.conftest import ADMIN, PLAYER, auth

HELPER, ADDED = 9002, 9003  # an admin from .env who is not the first one; one added in the bot
GROUP = -100500
LINE = "Звёзды отправляет главный админ."
PRICES = "Цены меняет только главный админ."
DISCOUNT = "Скидку больше 50% даёт только главный админ."
TERMS = "Подарки и условия вывода меняет только главный админ."
ROOM, SETTINGS = "/api/admin/room", "/api/admin/settings"
# Every change of the editor: a new one is in no set until somebody decides whose it is.
WITH_PRICES = {("PATCH", SETTINGS), ("PUT", ROOM)}
MAIN_ONLY = {  # the whole of it (test_admin_reels.py); the second only judges a draft
    ("PUT", "/api/admin/reels"),
    ("POST", "/api/admin/reels/check"),
    ("POST", "/api/admin/deleter/start"),
    ("POST", "/api/admin/deleter/verify"),
    ("POST", "/api/admin/deleter/password"),
    ("POST", "/api/admin/deleter/cancel"),
    ("POST", "/api/admin/deleter/check"),
    ("DELETE", "/api/admin/deleter"),
}
FOR_ALL = {
    ("POST", "/api/admin/prizes"),
    ("PATCH", "/api/admin/games/{game_id}"),
    ("PATCH", "/api/admin/prizes/{prize_id}"),
    ("DELETE", "/api/admin/prizes/{prize_id}"),
    ("POST", "/api/admin/prizes/{prize_id}/move"),
    ("PUT", "/api/admin/payout"),  # the paid wheel's return: chances, not a payout
    ("PUT", "/api/admin/set"),  # chances and limits, no price (test_economy_set.py)
    ("POST", "/api/admin/peeks/{link_id}/cut"),
    ("POST", "/api/admin/peeks/{link_id}/action"),
    ("DELETE", "/api/admin/peeks/{link_id}"),
    ("POST", "/api/admin/scenarios"),
    ("PATCH", "/api/admin/scenarios/{scenario_id}"),
    ("POST", "/api/admin/scenarios/{scenario_id}/copy"),
    ("DELETE", "/api/admin/scenarios/{scenario_id}"),
}


@pytest.fixture
def config() -> Settings:
    return Settings(
        bot_token=TEST_TOKEN, webapp_url="https://games.test", admin_ids=(ADMIN, HELPER)
    )


@pytest.fixture(autouse=True)
async def people(sessionmaker: async_sessionmaker) -> None:
    async with sessionmaker() as session:
        session.add(User(id=PLAYER, first_name="Анна"))
        session.add(User(id=ADDED, first_name="Ира"))
        session.add(Admin(user_id=ADDED, added_by=ADMIN))
        await session.commit()


async def _withdraw(maker: async_sessionmaker, bot: Bot, config: Settings) -> dict[int, Any]:
    async with maker() as session:
        await pay_out(Uow(session), bot, config, PLAYER, 650, "wd-req-00001")
    assert isinstance(bot.session, RecordingSession)
    return {c.chat_id: c for c in bot.session.calls if type(c).__name__ == "SendMessage"}


def _buttons(message: Any) -> list[str]:
    markup = message.reply_markup
    return [b.text for row in markup.inline_keyboard for b in row] if markup else []


async def _saved(maker: async_sessionmaker) -> dict[str, str]:
    async with maker() as session:
        return {r.key: r.value for r in await session.scalars(select(Setting))}


async def _room(web: TestClient) -> dict[str, Any]:
    """The wheel as the page sends it back: the packs always come along."""
    now = await (await web.get(ROOM, headers=auth(ADMIN))).json()
    sectors = [{"stars": s["stars"], "weight": s["weight"]} for s in now["sectors"]]
    return {"sectors": sectors, "packs": now["packs"]}


async def test_only_the_main_admin_gets_the_buttons_of_a_withdrawal(
    sessionmaker: async_sessionmaker, bot: Bot, config: Settings
) -> None:
    told = await _withdraw(sessionmaker, bot, config)
    assert set(told) == {ADMIN, HELPER, ADDED}
    assert _buttons(told[ADMIN]) == ["✅ Отправил", "↩️ Вернуть ⭐", "⛔ Отклонить и бан"]
    assert LINE not in told[ADMIN].text
    for user_id in (HELPER, ADDED):
        assert "⭐ 650" in told[user_id].text and told[user_id].text.endswith(LINE)
        assert _buttons(told[user_id]) == []


async def test_a_group_of_admins_gets_the_buttons_and_the_line(
    sessionmaker: async_sessionmaker, bot: Bot, config: Settings, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(config, "admin_chat_id", GROUP)
    told = await _withdraw(sessionmaker, bot, config)
    assert set(told) == {GROUP}
    assert len(_buttons(told[GROUP])) == 3 and told[GROUP].text.endswith(LINE)


@pytest.mark.parametrize("user_id", [HELPER, ADDED])
@pytest.mark.parametrize("body", [{"price_stars": 1}, {"price_cents": 1}])
async def test_another_admin_cannot_change_the_price_of_a_try(
    web: TestClient, sessionmaker: async_sessionmaker, user_id: int, body: dict
) -> None:
    before = await _saved(sessionmaker)
    body = {**body, "reminder_hour": 9}
    resp = await web.patch(SETTINGS, json=body, headers=auth(user_id))
    assert resp.status == 400 and (await resp.json())["message"] == PRICES
    assert await _saved(sessionmaker) == before
    assert (await web.patch(SETTINGS, json=body, headers=auth(ADMIN))).status == 200


@pytest.mark.parametrize("change", [{"spin_price": 24}, {"packs": [1, 2]}])
async def test_another_admin_saves_the_rooms_wheel_but_not_its_prices(
    web: TestClient, sessionmaker: async_sessionmaker, change: dict
) -> None:
    body, before = await _room(web), await _saved(sessionmaker)
    refused = await web.put(ROOM, json={**body, **change}, headers=auth(HELPER))
    assert refused.status == 400 and (await refused.json())["message"] == PRICES
    assert await _saved(sessionmaker) == before
    same = await web.put(ROOM, json={**body, "spin_price": 25}, headers=auth(HELPER))
    assert same.status == 200, await same.text()
    main = await web.put(ROOM, json={**body, **change}, headers=auth(ADMIN))
    assert main.status == 200, await main.text()


async def test_a_save_without_prices_keeps_the_ones_changed_meanwhile(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    body, packs = await _room(web), (await _saved(sessionmaker)).get("game_star_packs")
    body["sectors"][1]["weight"] += 1
    wheel = {"sectors": body["sectors"]}  # what the page sends when its prices were not touched
    assert (await web.put(ROOM, json=wheel, headers=auth(HELPER))).status == 200
    assert (await _saved(sessionmaker)).get("game_star_packs") == packs
    new = {"spin_price": 33, "packs": [10, 20]}
    assert (await web.put(ROOM, json={**body, **new}, headers=auth(ADMIN))).status == 200
    wheel["sectors"][1]["weight"] += 1
    resp = await web.put(ROOM, json=wheel, headers=auth(HELPER))
    saved = await resp.json()
    assert resp.status == 200, saved
    assert saved["sectors"][1]["weight"] == wheel["sectors"][1]["weight"]
    assert {key: saved[key] for key in new} == new
    for change in ({"spin_price": 24}, {"packs": [1, 2]}):
        refused = await web.put(ROOM, json={**wheel, **change}, headers=auth(HELPER))
        assert refused.status == 400 and (await refused.json())["message"] == PRICES


async def _discounts(web: TestClient) -> dict[int, tuple[int, int]]:
    pool = (await (await web.get("/api/admin/editor", headers=auth(ADMIN))).json())["pool"]
    return {p["id"]: (p["discount"], p["weight"]) for p in pool["prizes"]}


@pytest.mark.parametrize("coupon", [False, True])
@pytest.mark.parametrize("user_id", [HELPER, ADDED])
async def test_another_admin_puts_no_discount_over_50_on_the_wheel(
    web: TestClient, user_id: int, coupon: bool
) -> None:
    prizes, before = "/api/admin/prizes", await _discounts(web)
    big = {"videos": 0, "weight": 1, "discount": 51, "coupon": coupon}
    refused = await web.post(prizes, json=big, headers=auth(user_id))
    assert refused.status == 400 and (await refused.json())["message"] == DISCOUNT
    assert await _discounts(web) == before
    allowed = await web.post(prizes, json={**big, "discount": 50}, headers=auth(user_id))
    assert allowed.status == 200, await allowed.text()
    [new] = set(await _discounts(web)) - set(before)
    raised = await web.patch(f"{prizes}/{new}", json={"discount": 90}, headers=auth(user_id))
    assert raised.status == 400 and (await raised.json())["message"] == DISCOUNT
    main = await web.patch(f"{prizes}/{new}", json={"discount": 90}, headers=auth(ADMIN))
    assert main.status == 200, await main.text()
    # a big one the main admin gave stays as it is, and its other numbers are everybody's
    for body in ({"weight": 2}, {"discount": 90, "weight": 3}):
        kept = await web.patch(f"{prizes}/{new}", json=body, headers=auth(user_id))
        assert kept.status == 200, await kept.text()
    assert (await _discounts(web))[new] == (90, 3)


@pytest.mark.parametrize(
    "change",
    [
        {"withdraw_days": 1},
        {"withdraw_min": 1},
        {"gift_super_stars": 1},
        {"gift_super_videos": 500},
        {"gift_full_stars": 1},
        {"gift_full_tariff": 7},
    ],
)
async def test_another_admin_saves_the_room_but_not_its_gifts_and_withdrawal(
    web: TestClient, sessionmaker: async_sessionmaker, change: dict[str, int]
) -> None:
    now = await (await web.get(ROOM, headers=auth(ADMIN))).json()
    terms = {key: now[key] for key in now if key.startswith(("withdraw_", "gift_"))}
    del terms["gift_tariffs"]
    body, before = await _room(web) | terms, await _saved(sessionmaker)
    refused = await web.put(ROOM, json=body | change, headers=auth(HELPER))
    assert refused.status == 400 and (await refused.json())["message"] == TERMS
    assert await _saved(sessionmaker) == before
    body["sectors"][1]["weight"] += 1  # a page that sends them back as they are saves its sectors
    same = await web.put(ROOM, json=body, headers=auth(HELPER))
    assert same.status == 200, await same.text()
    main = await web.put(ROOM, json=body | change, headers=auth(ADMIN))
    saved = await main.json()
    assert main.status == 200, saved
    assert {key: saved[key] for key in change} == change


@pytest.mark.parametrize(("user_id", "main"), [(ADMIN, True), (HELPER, False), (ADDED, False)])
async def test_the_editor_is_told_whether_this_admin_sets_the_prices(
    web: TestClient, user_id: int, main: bool
) -> None:
    body, headers = await _room(web), auth(user_id)
    editor = await web.get("/api/admin/editor", headers=headers)
    assert (await editor.json())["main_admin"] is main
    assert (await (await web.get(ROOM, headers=headers)).json())["main_admin"] is main
    saved = await web.put(ROOM, json=body, headers=headers)
    assert saved.status == 200 and (await saved.json())["main_admin"] is main


def test_every_change_of_the_editor_is_in_one_list(
    config: Settings, sessionmaker: async_sessionmaker, bot: Bot
) -> None:
    routes = build_app(config, sessionmaker, bot).router.routes()
    changes = {
        (route.method, route.resource.canonical)
        for route in routes
        if route.resource is not None and route.method not in ("GET", "HEAD")
    }
    assert {
        c for c in changes if c[1].startswith("/api/admin/")
    } == WITH_PRICES | MAIN_ONLY | FOR_ALL
