"""The payouts, the prices, the ways to pay and the copy of the database are the main admin's
(services/main_only.py). Another admin, from .env or added in the bot, does not see their buttons;
an old button and an answer to an old question are refused and change nothing."""

from typing import Any

import pytest
from aiogram import Bot
from aiogram.fsm.context import FSMContext
from aiogram.fsm.storage.base import StorageKey
from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.admins import Admin
from shop_bot.db.models.content import Setting
from shop_bot.db.models.room import Payout
from shop_bot.db.models.shop import User
from shop_bot.db.models.tariffs import FullAccessTariff
from shop_bot.handlers.admin.common import AdminInput, adm
from shop_bot.repos.uow import Uow
from tests.handlers.harness import ADMIN_ID, TEST_TOKEN, USER_ID, Chatter, RecordingSession

HELPER, ADDED = 77, 78  # an admin from .env who is not the first one; one added in the bot
PAYOUT = TARIFF = 901
PAYOUTS = "Выплатами звёзд занимается только главный админ."
PRICES = "Цены меняет только главный админ."
PAYMENT = "Способы оплаты меняет только главный админ."
BACKUP = "Резервную копию скачивает только главный админ."
PRESSES = [
    (adm("payouts"), PAYOUTS),
    *((adm("payouts", action, PAYOUT), PAYOUTS) for action in ("sent", "reject", "ban", "banok")),
    (adm("backup"), BACKUP),
    (adm("backup", "make"), BACKUP),
    *(
        (adm("video_prices", "set", value=key), PRICES)
        for key in (
            *("video_price_cents", "video_price_stars"),
            *("video_options", "video_min", "video_max"),
        )
    ),
    (adm("tariffs", "stars", TARIFF), PRICES),
    (adm("tariffs", "cents", TARIFF), PRICES),
    *((adm("games", action), PRICES) for action in ("price_stars", "price_usd", "chests_price")),
    (adm("games", "chests_set", value="300"), PRICES),
    (adm("settings", "toggle", value="cryptobot_enabled"), PAYMENT),
    (adm("settings", "toggle", value="stars_enabled"), PAYMENT),
    (adm("settings", "edit", value="invoice_minutes"), PAYMENT),
    (adm("videos", "premium_off"), "Продажи премиума переключает только главный админ."),
]
ANSWERS: list[tuple[dict[str, Any], str, str]] = [
    ({"kind": "video_setting", "key": "video_price_cents"}, "7", PRICES),
    ({"kind": "video_setting", "key": "video_price_stars"}, "7", PRICES),
    ({"kind": "video_setting", "key": "video_max"}, "70", PRICES),
    ({"kind": "try_price_stars"}, "7", PRICES),
    ({"kind": "try_price_usd"}, "7", PRICES),
    ({"kind": "tariff_stars", "tariff_id": TARIFF}, "7", PRICES),
    ({"kind": "tariff_cents", "tariff_id": TARIFF}, "7", PRICES),
    ({"kind": "setting", "key": "invoice_minutes"}, "7", PAYMENT),
    ({"kind": "stars_limit"}, "7", "Обойму ботов для звёзд меняет только главный админ."),
]


@pytest.fixture
def config() -> Settings:
    return Settings(bot_token=TEST_TOKEN, admin_ids=(ADMIN_ID, HELPER))


@pytest.fixture(autouse=True)
async def shop(sessionmaker: async_sessionmaker) -> None:
    async with sessionmaker() as session:
        session.add(User(id=USER_ID, first_name="Анна", username="anna"))
        session.add(User(id=ADDED, first_name="Ира"))
        session.add(Admin(user_id=ADDED, added_by=ADMIN_ID))
        session.add(
            Payout(id=PAYOUT, user_id=USER_ID, amount=120, status="new", request_id="pay-req-1")
        )
        session.add(FullAccessTariff(id=TARIFF, name="Тариф", price_stars=500, price_cents=900))
        await session.commit()


@pytest.fixture
def main(dp, bot: Bot) -> Chatter:
    assert isinstance(bot.session, RecordingSession)
    return Chatter(dp, bot, bot.session, ADMIN_ID)


@pytest.fixture(params=[HELPER, ADDED], ids=["env", "added"])
async def helper(request: pytest.FixtureRequest, dp, bot: Bot) -> Chatter:
    assert isinstance(bot.session, RecordingSession)
    chatter = Chatter(dp, bot, bot.session, request.param)
    await chatter.say("/admin")
    return chatter


async def _money(maker: async_sessionmaker) -> list[object]:
    """What the main admin's screens write."""
    async with maker() as session:
        settings = {r.key: r.value for r in await session.scalars(select(Setting))}
        payout = await session.get(Payout, PAYOUT)
        tariff = await session.get(FullAccessTariff, TARIFF)
        user = await session.get(User, USER_ID)
        assert payout is not None and tariff is not None and user is not None
        return [
            settings,
            (payout.status, payout.sent_at),
            (tariff.price_stars, tariff.price_cents),
            (user.banned, user.game_stars, user.game_stars_out),
        ]


async def _answer(chatter: Chatter, payload: dict[str, Any], text: str) -> FSMContext:
    """The admin types `text` in answer to a question the bot asked before."""
    key = StorageKey(chatter.bot.id, chatter.user_id, chatter.user_id)
    state = FSMContext(chatter.dp.storage, key)
    await state.set_state(AdminInput.value)
    await state.update_data(admin_input={"cancel": adm("menu"), **payload})
    await chatter.say(text)
    return state


def _said(chatter: Chatter) -> str:
    sent = [c for c in chatter.session.calls if type(c).__name__ == "SendMessage"]
    return str(sent[-1].text)


@pytest.mark.parametrize(("press", "refusal"), PRESSES)
async def test_an_old_button_is_refused_and_changes_nothing(
    helper: Chatter, sessionmaker: async_sessionmaker, press: str, refusal: str
) -> None:
    before = await _money(sessionmaker)
    await helper.press_data(press)
    assert helper.alerts()[-1] == refusal
    assert await _money(sessionmaker) == before
    assert not [c for c in helper.session.calls if type(c).__name__ == "SendDocument"]


@pytest.mark.parametrize(("payload", "text", "refusal"), ANSWERS)
async def test_an_answer_to_an_old_question_is_refused_and_ends_the_question(
    helper: Chatter, sessionmaker: async_sessionmaker, payload: dict, text: str, refusal: str
) -> None:
    before = await _money(sessionmaker)
    state = await _answer(helper, payload, text)
    assert _said(helper) == refusal
    assert await _money(sessionmaker) == before
    assert await state.get_state() is None


@pytest.mark.parametrize("press", [p for p, _ in PRESSES if p != adm("backup", "make")])
async def test_the_main_admin_is_refused_nothing(main: Chatter, press: str) -> None:
    await main.say("/admin")
    await main.press_data(press)
    assert "главный админ" not in "".join(main.alerts())


@pytest.mark.parametrize(("payload", "text", "refusal"), ANSWERS)
async def test_the_main_admin_answers_and_it_is_saved(
    main: Chatter, sessionmaker: async_sessionmaker, payload: dict, text: str, refusal: str
) -> None:
    await main.say("/admin")
    before = await _money(sessionmaker)
    await _answer(main, payload, text)
    assert await _money(sessionmaker) != before


async def test_another_admin_sees_the_ways_to_pay_as_text(helper: Chatter, main: Chatter) -> None:
    for chatter in (helper, main):
        await chatter.press_data(adm("settings", value="pay"))
    assert "Оплата через CryptoBot: вкл\n" in helper.text()
    assert "Сколько минут действует счёт: 60\n" in helper.text()
    assert "Нажмите" not in helper.text() and PAYMENT in helper.text()
    assert helper.buttons() == ["⬅️ К настройкам", "🏠 Админка"]
    assert "Оплата через CryptoBot: вкл" in main.buttons()


async def test_another_admin_is_not_offered_the_backup(helper: Chatter, main: Chatter) -> None:
    for chatter in (helper, main):
        await chatter.press_data(adm("settings"))
    assert "💾 Резервная копия" not in helper.buttons()
    assert "💾 Резервная копия" in main.buttons()


async def test_another_admin_sees_the_games_prices_as_text(helper: Chatter, main: Chatter) -> None:
    for chatter in (helper, main):
        await chatter.press_data(adm("games"))
    money = ("Цена попытки", "Выплаты звёзд", "Видео в сундуке")
    assert not [b for b in helper.buttons() for word in money if word in b]
    assert len([b for b in main.buttons() for word in money if word in b]) == 4
    assert "Попытка: ⭐ 25 · $0.50" in helper.text()
    assert "Видео в сундуке: 🎟 3" in helper.text()
    assert "💸 Выплаты звёзд: ждут 1 — их отправляет главный админ." in helper.text()
    assert "💸 Выплаты звёзд: ждут" not in main.text()


async def test_another_admin_sees_the_video_prices_as_text(helper: Chatter, main: Chatter) -> None:
    for chatter in (helper, main):
        await chatter.press_data(adm("video_prices"))
    assert helper.buttons() == ["⬅️ Видео", "🏠 Админка"]
    for line in ("💲 $1", "⭐ 80", "🔢 Кнопки: 1, 5", "⬇️ Минимум: 1", "⬆️ Максимум: 50"):
        assert line in helper.text() and line in main.buttons()


async def test_another_admin_sees_a_tariffs_prices_as_text(helper: Chatter, main: Chatter) -> None:
    for chatter in (helper, main):
        await chatter.press_data(adm("tariffs", "item", TARIFF))
    assert "⭐ Цена: 500" in helper.text() and "💲 Цена: $9" in helper.text()
    assert not [b for b in helper.buttons() if "Цена" in b]
    assert {"✏️ Цена ⭐", "✏️ Цена $"} <= set(main.buttons())


async def test_the_other_admins_keep_the_rest(
    helper: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await helper.press_data(adm("tariffs", "toggle", TARIFF))
    await helper.press_data(adm("games", "remind"))
    await helper.press_data(adm("users", "ban", USER_ID))
    await _answer(helper, {"kind": "game_cap", "field": "week_videos"}, "9")
    await _answer(helper, {"kind": "setting", "key": "bot_description"}, "Магазин")
    await _answer(helper, {"kind": "tariff_name", "tariff_id": TARIFF}, "Новый")
    assert "главный админ" not in "".join(helper.alerts())
    async with sessionmaker() as session:
        settings = {r.key: r.value for r in await session.scalars(select(Setting))}
        tariff = await session.get(FullAccessTariff, TARIFF)
        user = await session.get(User, USER_ID)
    assert (settings["game_week_video_cap"], settings["bot_description"]) == ("9", "Магазин")
    assert settings["luck_reminder_enabled"] == "0"
    assert tariff is not None and (tariff.enabled, tariff.name) == (False, "Новый")
    assert user is not None and user.banned


async def test_only_the_main_admin_opens_and_closes_the_payment_from_the_account(
    helper: Chatter, main: Chatter, sessionmaker: async_sessionmaker
) -> None:
    for chatter, kept in ((helper, "1"), (main, "0")):
        await chatter.press_data(adm("games"))
        assert ("💰 Попытки со счёта: вкл" in chatter.buttons()) is (chatter is main)
        assert "💰 Попытки со счёта: можно" in chatter.text()
        await chatter.press_data(adm("games", "account"))
        async with sessionmaker() as session:
            assert await Uow(session).settings.get("tries_account_enabled") == kept
    assert any(PAYMENT in alert for alert in helper.alerts())


async def test_with_no_admin_ids_nobody_is_main_and_nothing_breaks(
    dp, bot: Bot, config: Settings, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(config, "admin_ids", ())
    assert isinstance(bot.session, RecordingSession)
    added = Chatter(dp, bot, bot.session, ADDED)
    await added.say("/admin")
    await added.press("⚙️ Настройки")
    await added.press("💳 Оплата")
    assert PAYMENT in added.text()
    await added.press_data(adm("payouts"))
    assert added.alerts()[-1] == PAYOUTS
