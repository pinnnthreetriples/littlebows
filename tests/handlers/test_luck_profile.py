"""«🍀 Зона удачи» as the player's profile: a rich message with the player's numbers, the
withdrawal line once it is there, the plain screen when Telegram refuses the rich one, the same
message edited on a second press, and «Пополнить» through the common payment screen."""

from datetime import UTC, datetime
from typing import Any

import pytest
from aiogram import Bot
from aiogram.exceptions import TelegramBadRequest
from aiogram.methods import TelegramMethod
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.handlers.user import games as games_handler
from shop_bot.services.games import profile
from shop_bot.services.games.profile import Withdrawal
from shop_bot.services.personal_discount import Active
from tests.handlers.cryptobot_fake import CB_API, CB_TOKEN
from tests.handlers.harness import ADMIN_ID, TEST_TOKEN, Chatter, RecordingSession
from tests.handlers.test_games_screen import _only_wheel, _web_apps

URL = "https://games.test"
GAME = f"{URL}/next/"
PLAY, WITHDRAW, TRIES = "▶️ Играть", "💸 Вывести", "🎟 Купить попытки"
TOP = "<h3>🍀 Зона удачи</h3><p>⭐ Звёзды — <b>0</b><br>🔑 Ключи — <b>0</b>"
NOT_OPEN = (
    "<blockquote>Окно вывода откроется при первом входе в секретную комнату с ключом</blockquote>"
)


@pytest.fixture
def config() -> Settings:
    return Settings(
        bot_token=TEST_TOKEN,
        admin_ids=frozenset({ADMIN_ID}),
        webapp_url=URL,
        cryptobot_token=CB_TOKEN,
        cryptobot_api_base=CB_API,
    )


async def _open(client: Chatter, sessionmaker: async_sessionmaker) -> None:
    await _only_wheel(sessionmaker)
    await client.say("/start")
    await client.tap("🍀 Зона удачи")


async def test_a_discount_ends_at_the_players_own_time(
    client: Chatter, sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    ends = datetime(2030, 1, 1, 12, 0)  # naive UTC, as the promo codes keep it

    async def found(*_args: object, **_kwargs: object) -> Active:
        return Active(50, "WIN", ends, won=True)

    monkeypatch.setattr(profile, "own", found)
    await _open(client, sessionmaker)
    unix = int(ends.replace(tzinfo=UTC).timestamp())
    time = f'<tg-time unix="{unix}" format="t">15:00</tg-time>'  # Moscow, for an old client
    assert client.rich() == f"{TOP}<br>🏷 Скидка на видео −<b>50</b>% до {time}</p>{NOT_OPEN}"


RULES_URL = "https://telegram.org/tos/content-creator-rewards#4-1-balance"
# while the window runs, Telegram's rules on the 21 days are a link under the days
RULES = f'📜 Почему столько ждать — <a href="{RULES_URL}">правила Telegram</a>'


@pytest.mark.parametrize(
    ("found", "shown"),
    [
        (
            Withdrawal(opened=False),
            "Окно вывода откроется при первом входе в секретную комнату с ключом",
        ),
        (Withdrawal(opened=True, days_left=14), f"⏳ До вывода <b>14</b> дней<br>{RULES}"),
        (Withdrawal(opened=True, days_left=1), f"⏳ До вывода <b>1</b> день<br>{RULES}"),
        (Withdrawal(opened=True, stars=600), "✅ Можно вывести <b>600</b> ★"),
        (Withdrawal(opened=True, short=40), "До вывода не хватает <b>40</b> ★"),
        (
            Withdrawal(opened=True, need_deposit=True, wager_left=900),
            "Для вывода нужно хотя бы раз купить попытки за Telegram Stars или криптовалюту.",
        ),
        (
            Withdrawal(opened=True, wager_left=900),
            "Для вывода нужно сыграть в играх ещё на <b>900</b> ⭐.",
        ),
    ],
)
async def test_the_withdrawal_line_and_button_come_with_the_withdrawal(
    client: Chatter,
    sessionmaker: async_sessionmaker,
    monkeypatch: pytest.MonkeyPatch,
    found: Withdrawal,
    shown: str,
) -> None:
    async def withdrawal(*_args: object) -> Withdrawal:
        return found

    monkeypatch.setattr(games_handler, "withdrawal", withdrawal)
    await _open(client, sessionmaker)
    tag = "blockquote" if shown[:1].isalpha() else "p"  # a sentence is a note, a number line not
    assert client.rich() == f"{TOP}</p><{tag}>{shown}</{tag}>"
    assert client.buttons() == [WITHDRAW, TRIES, PLAY, "Назад"]
    assert _web_apps(client) == [(WITHDRAW, f"{GAME}?open=withdraw"), (PLAY, GAME)]


async def test_a_refused_rich_message_leaves_the_plain_screen(
    client: Chatter, sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    """An old client or a new rule at Telegram: the same lines and buttons, as a plain message."""
    real = RecordingSession.make_request

    async def refusing(
        self: RecordingSession, bot: Bot, method: TelegramMethod[Any], timeout: int | None = None
    ) -> Any:
        if getattr(method, "rich_message", None) is not None:
            self.calls.append(method)
            raise TelegramBadRequest(method=method, message="Bad Request: RICH_MESSAGE_INVALID")
        return await real(self, bot, method, timeout)

    monkeypatch.setattr(RecordingSession, "make_request", refusing)
    await _open(client, sessionmaker)
    assert client.text() == (
        "🍀 Зона удачи\n\n⭐ Звёзды — 0\n🔑 Ключи — 0\n\n"
        "Окно вывода откроется при первом входе в секретную комнату с ключом"
    )
    assert client.buttons() == [WITHDRAW, TRIES, PLAY, "Назад"]
    assert _web_apps(client) == [(WITHDRAW, f"{GAME}?open=withdraw"), (PLAY, GAME)]


async def test_a_second_press_leaves_one_screen(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    """A menu key sends the screen under the typed text, as every section does; the old screen
    goes, so the chat never holds two."""
    await _open(client, sessionmaker)
    sent = [c for c in client.session.calls if type(c).__name__ == "SendRichMessage"]
    shown = client.session.sent_ids[id(sent[-1])]
    before = len(client.session.calls)
    await client.tap("🍀 Зона удачи")
    calls = client.session.calls[before:]
    assert [type(c).__name__ for c in calls].count("SendRichMessage") == 1
    assert shown in [c.message_id for c in calls if type(c).__name__ == "DeleteMessage"]


@pytest.mark.usefixtures("topup_on")
async def test_coming_back_by_a_button_edits_the_same_message(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _open(client, sessionmaker)
    assert client.last is not None
    shown = client.last.message_id
    await client.press("⭐ Пополнить")
    before = len(client.session.calls)
    await client.press("Назад")
    edit = client.session.calls[before:]
    assert [type(c).__name__ for c in edit if "Send" in type(c).__name__] == []
    rich = next(c for c in edit if type(c).__name__ == "EditMessageText")
    assert rich.message_id == shown and rich.rich_message is not None
    assert (client.rich() or "").startswith(TOP)


@pytest.mark.usefixtures("topup_on")
async def test_top_up_picks_a_pack_then_pays_in_the_bot(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _open(client, sessionmaker)
    await client.press("⭐ Пополнить")
    assert client.text() == "⭐ Сколько звёзд пополнить?"
    assert client.buttons() == ["⭐ 50", "⭐ 100", "⭐ 250", "⭐ 500", "Назад"]
    assert client.rich() == "<p>⭐ Сколько звёзд пополнить?</p>"  # a prompt, no quote
    packs = [b.style for row in client.markup().inline_keyboard[:-1] for b in row]
    assert packs == ["primary"] * 4
    assert _web_apps(client) == []  # no Mini App on the way to pay
    await client.press("⭐ 100")
    assert client.text().startswith("Звёзды для игр: 100\n⭐ 100")
    assert "💲 Оплатить CryptoBot" in client.buttons()
    await client.press("Назад")  # back from the payment screen to the packs
    assert client.text() == "⭐ Сколько звёзд пополнить?"
    await client.press("Назад")
    assert (client.rich() or "").startswith(TOP)


@pytest.mark.usefixtures("topup_on")
async def test_no_stars_are_sold_while_the_game_is_closed(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _only_wheel(sessionmaker, switch=False)
    await client.say("/start")
    await client.press_data("s:stars_topup:0")  # a button of an older message
    assert client.text().startswith("🛠 Идут технические работы")


async def test_with_the_top_up_closed_an_old_button_shows_the_profile(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _open(client, sessionmaker)
    await client.press_data("s:stars_topup:0")
    assert (client.rich() or "").startswith(TOP) and client.buttons() == [
        WITHDRAW,
        TRIES,
        PLAY,
        "Назад",
    ]
    await client.press_data("s:stars_pack:100")
    assert "Оплатить" not in " ".join(client.buttons())
