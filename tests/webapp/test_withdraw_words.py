"""What a player is told while a purchase or play is missing for the withdrawal: in Russian the bought
tries left to play, in the other languages the purchase or the stars."""

import pytest
from aiohttp.test_utils import TestClient
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.shop import User
from shop_bot.repos.uow import Uow
from shop_bot.services.games.antifraud import tries_left, tries_word
from shop_bot.services.games.profile import Withdrawal, withdrawal_line
from shop_bot.services.i18n import using
from tests.webapp.conftest import PLAYER, open_game
from tests.webapp.withdraw_helpers import DAYS, deposit, give, ready, take, window

pytestmark = pytest.mark.usefixtures("new_game_on")


def test_the_tries_follow_russian_plurals() -> None:
    forms = {
        "попытку, купленную за деньги": (1, 21, 101),
        "попытки, купленные за деньги": (2, 3, 4, 22, 104),
        "попыток, купленных за деньги": (5, 10, 11, 12, 14, 20, 40, 111, 112),
    }
    for word, numbers in forms.items():
        assert {tries_word(n) for n in numbers} == {word}


@pytest.mark.parametrize(
    ("price", "need_deposit", "wager_left", "tries"),
    [
        (25, False, 1000, 40),
        (25, True, 1000, 40),
        (25, False, 1001, 41),  # rounded up
        (25, False, 1, 1),
        (25, True, 0, 1),  # a purchase alone
        (30, False, 1000, 34),
    ],
)
async def test_the_wager_is_counted_in_tries_at_their_price(
    sessionmaker: async_sessionmaker, price: int, need_deposit: bool, wager_left: int, tries: int
) -> None:
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.settings.set("game_try_price_stars", str(price))
        assert await tries_left(uow, need_deposit, wager_left) == tries


async def _refusal(web: TestClient) -> tuple[str, str]:
    resp = await take(web)
    body = await resp.json()
    assert resp.status == 400
    return body["error"], body["message"]


async def _lang(maker: async_sessionmaker, lang: str) -> None:
    async with maker() as session:
        user = await session.get(User, PLAYER)
        assert user is not None
        user.lang = lang
        await session.commit()


DEPOSIT = (
    "You need to have bought tries with Telegram Stars or crypto at least once to withdraw. "
    "Tries bought from the balance do not count."
)
WAGER = "Play games for {} ⭐ more to withdraw. Only tries bought with money count."


@pytest.mark.parametrize(
    ("bought", "error", "english"),
    [(False, "deposit_required", DEPOSIT), (True, "wager_required", WAGER.format(1200))],
)
async def test_a_refusal_counts_tries_in_russian_only(
    web: TestClient, sessionmaker: async_sessionmaker, bought: bool, error: str, english: str
) -> None:
    await open_game(sessionmaker)
    await give(sessionmaker, keys=1, stars=600)
    if bought:
        await deposit(sessionmaker)
    await window(sessionmaker, DAYS + 1)
    assert await _refusal(web) == (error, "Тебе осталось сыграть 48 попыток, купленных за деньги.")
    await _lang(sessionmaker, "en")
    assert await _refusal(web) == (error, english)


async def test_a_purchase_alone_is_one_try(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    await open_game(sessionmaker)
    async with sessionmaker() as session:
        await Uow(session).settings.set("withdraw_wager_x", "0")
        await session.commit()
    await give(sessionmaker, keys=1, stars=600)
    await window(sessionmaker, DAYS + 1)
    assert await _refusal(web) == (
        "deposit_required",
        "Тебе осталось сыграть 1 попытку, купленную за деньги.",
    )


async def test_a_window_still_running_is_not_open_yet(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    await open_game(sessionmaker)
    await ready(sessionmaker)
    await window(sessionmaker, 1)
    assert await _refusal(web) == ("not_ready", "Вывод ещё не открыт.")


def test_the_bots_profile_still_counts_stars_in_english() -> None:
    with using("en"):
        text, entities = withdrawal_line(Withdrawal(opened=True, wager_left=900, tries_left=36))
        asked, _ = withdrawal_line(Withdrawal(opened=True, need_deposit=True, tries_left=1))
    assert text == WAGER.format(900)
    assert [(e.type, e.offset, e.length) for e in entities] == [("bold", 15, 3)]
    assert asked == DEPOSIT
