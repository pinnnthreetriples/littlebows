"""The page's texts reach every player in his language: each has a translation in all 12 languages,
the page asks only for texts the server has, and the server answers in the player's language."""

import re

import pytest
from aiohttp.test_utils import TestClient
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.shop import User
from shop_bot.repos.uow import Uow
from shop_bot.services.i18n import BASE, LANGS, catalog
from shop_bot.webapp import static_files
from shop_bot.webapp.ui_texts import UI_TEXTS
from tests.webapp.conftest import PLAYER, auth

JS = static_files.STATIC / "js"
OWNERS = {
    "editor.js",
    "sheet.js",
    "scenarios.js",
    "samples-edit.js",
    "room-editor.js",
    "mock.js",
}  # the owner's editor and the mock are Russian
ASKED = re.compile(r"""\bTH?\(\s*'((?:[^'\\]|\\.)*)'""")
TRANSLATED = [code for code in LANGS if code != BASE]


def _asked() -> set[str]:
    texts: set[str] = set()
    for path in JS.rglob("*.js"):
        if path.name not in OWNERS:
            texts |= {
                m.replace("\\'", "'") for m in ASKED.findall(path.read_text(encoding="utf-8"))
            }
    return texts


def test_the_page_asks_for_exactly_the_texts_the_server_has() -> None:
    asked = _asked()
    assert len(asked) > 40
    assert asked == set(UI_TEXTS), asked ^ set(UI_TEXTS)


def test_the_page_has_no_other_russian_text_for_players() -> None:
    cyrillic = re.compile(r"[А-Яа-яЁё]")
    for path in JS.rglob("*.js"):
        if path.name in OWNERS:
            continue
        for number, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
            code = ASKED.sub("", line).split("//")[0]
            assert not cyrillic.search(code), f"{path.name}:{number}: {line.strip()}"


@pytest.mark.parametrize("lang", TRANSLATED)
def test_every_text_of_the_page_is_translated(lang: str) -> None:
    shipped = catalog(lang)["messages"]
    missing = [text for text in UI_TEXTS if not shipped.get(text, "").strip()]
    assert not missing, f"{lang}.json: {missing}"


def test_all_twelve_languages_are_covered() -> None:
    assert len(LANGS) == 12 and len(TRANSLATED) == 11


async def _player(maker: async_sessionmaker, lang: str | None) -> None:
    async with maker() as session:
        uow = Uow(session)
        uow.add(User(id=PLAYER, first_name="Анна", lang=lang))
        await uow.commit()


async def _state(web: TestClient) -> dict:
    return await (await web.get("/api/state", headers=auth())).json()


async def test_the_state_carries_the_texts_in_the_players_language(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    await _player(sessionmaker, "de")
    body = await _state(web)
    assert body["lang"] == "de" and set(body["ui"]) == set(UI_TEXTS)
    assert body["ui"]["Купить попытки"] == "Versuche kaufen"
    assert body["ui"]["Играть · попыток: {n}"] == "Spielen · Versuche: {n}"  # the page fills {n}
    assert {g["kind"]: g["title"] for g in body["games"]} == {
        "wheel": "Glücksrad", "dice": "Würfel", "mines": "Minesweeper",
    }  # fmt: skip


async def test_russian_players_get_the_texts_as_written(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    await _player(sessionmaker, "ru")
    body = await _state(web)
    assert body["lang"] == "ru" and all(k == v for k, v in body["ui"].items())
    assert body["games"][0]["title"] == "Колесо фортуны"


async def test_a_game_the_owner_renamed_keeps_his_name_in_every_language(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    await _player(sessionmaker, "de")
    async with sessionmaker() as session:
        uow = Uow(session)
        wheel = await uow.games.game_by_kind("wheel")
        assert wheel is not None
        wheel.title = "Рулетка"
        await uow.commit()
    assert (await _state(web))["games"][0]["title"] == "Рулетка"


async def test_a_stored_language_nobody_speaks_reads_as_the_base(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    await _player(sessionmaker, "xx")
    body = await _state(web)
    assert body["lang"] == "ru"
    assert body["games"][0]["title"] == "Колесо фортуны"
