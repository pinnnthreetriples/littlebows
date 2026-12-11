"""A guest's «open in Telegram» link opened by somebody else must not hand the site that person's
account: the site gets no session from a merge, games opened from the site carry no admin rights,
and «Выйти на всех устройствах» ends everything the site gave out."""

from datetime import UTC, datetime, timedelta

import pytest
from aiogram import Dispatcher
from aiogram.types import Chat, InlineKeyboardMarkup, Message, Update
from aiogram.types import User as TgUser
from aiohttp.test_utils import TestClient
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.shop import User
from shop_bot.repos.uow import Uow
from shop_bot.services import web_access
from shop_bot.webapp.keys import BOT
from shop_bot.webchat.page import STATIC
from tests.handlers.harness import TEST_TOKEN
from tests.webapp.conftest import init_data
from tests.webchat.conftest import BUYER, SITE

ADMIN = 4242  # the one who opens someone else's link: an admin, the worst case


@pytest.fixture
def site_config() -> Settings:
    return Settings(bot_token=TEST_TOKEN, webapp_url=SITE, admin_ids=frozenset({ADMIN}))


def _wcs(token: str) -> dict[str, str]:
    return {"Authorization": f"wcs {token}"}


def _dcs(token: str) -> dict[str, str]:
    return {"Authorization": f"dcs {token}"}


async def _guest(site: TestClient) -> tuple[str, str]:
    """«Начать» on the site: the guest's session and the /start parameter of its link."""
    token = (await (await site.post("/w/api/guest", json={})).json())["session"]
    me = await (await site.get("/w/api/me", headers=_wcs(token))).json()
    return token, me["telegram"].split("?start=", 1)[1]


async def _telegram(dp: Dispatcher, site: TestClient, user_id: int, text: str) -> None:
    message = Message(
        message_id=1,
        date=datetime.now(),
        chat=Chat(id=user_id, type="private"),
        from_user=TgUser(id=user_id, is_bot=False, first_name="Таня"),
        text=text,
    )
    await dp.feed_update(site.app[BOT], Update(update_id=1, message=message))


async def _signed_in(site: TestClient, maker: async_sessionmaker, user_id: int) -> str:
    async with maker() as session:
        uow = Uow(session)
        if await uow.users.get(user_id) is None:
            uow.add(User(id=user_id, first_name="Админ"))
        code = await web_access.new_code(uow, user_id)
        await uow.commit()
    resp = await site.post("/w/api/login", json={"code": code})
    assert resp.status == 200
    return (await resp.json())["session"]


async def _games(site: TestClient, session: str) -> str:
    resp = await site.post("/w/api/play", headers=_wcs(session), json={"url": f"{SITE}/"})
    assert resp.status == 200
    return (await resp.json())["url"].split("#dc=", 1)[1]


def _login_links(calls: list, chat_id: int) -> list[str]:
    found = []
    for call in calls:
        markup = getattr(call, "reply_markup", None)
        if getattr(call, "chat_id", None) != chat_id or not isinstance(
            markup, InlineKeyboardMarkup
        ):
            continue
        rows = markup.inline_keyboard
        found += [b.url for row in rows for b in row if b.url and "#login=" in b.url]
    return found


async def test_a_guests_link_opened_by_another_gives_the_site_no_session(
    site: TestClient, site_dp: Dispatcher
) -> None:
    guest, start = await _guest(site)
    assert len(start) <= 64
    socket = await site.ws_connect("/w/ws")
    await socket.send_json({"session": guest})
    assert (await socket.receive_json())["op"] == "ready"
    calls = site.app[BOT].session.calls
    seen = len(calls)

    await _telegram(site_dp, site, ADMIN, f"/start {start}")

    pushed = await socket.receive_json(timeout=5)
    while pushed["op"] != "moved":
        pushed = await socket.receive_json(timeout=5)
    assert pushed == {"op": "moved"}
    await socket.close()
    moved = await site.get("/w/api/me", headers=_wcs(guest))
    assert moved.status == 401
    assert await moved.json() == {"error": "moved", "message": ""}
    # The account's owner signs in to the site with the bot's one-time link, in Telegram.
    (link,) = _login_links(calls[seen:], ADMIN)
    resp = await site.post("/w/api/link", json={"token": link.split("#login=", 1)[1]})
    assert resp.status == 200
    me = await (await site.get("/w/api/me", headers=_wcs((await resp.json())["session"]))).json()
    assert me["guest"] is False and me["name"] == "Таня"


async def test_a_guests_code_does_not_open_the_account_it_moved_into(
    site: TestClient, site_dp: Dispatcher
) -> None:
    guest, start = await _guest(site)
    code = (await (await site.post("/w/api/code", headers=_wcs(guest), json={})).json())["code"]
    await _telegram(site_dp, site, ADMIN, f"/start {start}")
    assert (await site.post("/w/api/login", json={"code": code})).status == 401


async def test_games_opened_from_the_site_carry_no_admin_rights(
    site: TestClient, sessionmaker: async_sessionmaker
) -> None:
    games = _dcs(await _games(site, await _signed_in(site, sessionmaker, ADMIN)))
    assert (await site.get("/api/state", headers=games)).status == 200
    assert (await site.get("/api/admin/editor", headers=games)).status == 403
    telegram = {"Authorization": f"tma {init_data(ADMIN)}"}
    assert (await site.get("/api/admin/editor", headers=telegram)).status == 200


async def test_signing_out_everywhere_ends_games_sessions_and_the_code(
    site: TestClient, sessionmaker: async_sessionmaker
) -> None:
    session = await _signed_in(site, sessionmaker, BUYER)
    code = (await (await site.post("/w/api/code", headers=_wcs(session), json={})).json())["code"]
    games = _dcs(await _games(site, session))
    assert (await site.get("/api/state", headers=games)).status == 200

    assert (await site.post("/w/api/logout", headers=_wcs(session), json={})).status == 200

    assert (await site.get("/api/state", headers=games)).status == 401
    assert (await site.post("/w/api/login", json={"code": code})).status == 401


async def test_a_code_works_for_a_day(uow: Uow) -> None:
    uow.add(User(id=BUYER, first_name="Вера"))
    await uow.flush()
    code = await web_access.new_code(uow, BUYER)
    now = datetime.now(UTC).replace(tzinfo=None)
    day = timedelta(seconds=web_access.CODE_SECONDS)
    assert await web_access.user_of_code(uow, code, now=now + day - timedelta(minutes=1)) == BUYER
    assert await web_access.user_of_code(uow, code, now=now + day + timedelta(minutes=1)) is None
    access = await uow.web_chat.access(BUYER)
    assert access is not None
    access.code_at = None  # a code given before codes had a time: it no longer works
    assert await web_access.user_of_code(uow, code) is None


def test_the_page_takes_no_session_from_a_move_and_asks_before_another_account() -> None:
    """The page never puts a session from a "moved" answer into the browser, and a sign-in link
    of another account asks first (gate.js), so nobody's link quietly replaces a guest's."""
    api = (STATIC / "api.js").read_text(encoding="utf-8")
    chat = (STATIC / "chat.js").read_text(encoding="utf-8")
    assert "data.session" not in api and "op.session" not in chat
    gate = (STATIC / "gate.js").read_text(encoding="utf-8")
    from_link = gate.split("async function fromLink() {", 1)[1].split("\n}\n", 1)[0]
    assert from_link.index("switching(token)") < from_link.index('signIn("link"')
