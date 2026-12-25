"""A promo code with a discount over 50% is the main admin's (services/main_only.py), also when an
automatic notification or a prize of the games gives it. Another admin gives up to 50% and may
switch a big one off."""

import pytest
from aiogram import Bot
from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.notices import AutoNotice
from shop_bot.db.models.shop import PromoCode
from shop_bot.handlers.admin.common import adm
from shop_bot.repos.uow import Uow
from shop_bot.services.notices import rules
from tests.handlers.harness import ADMIN_ID, TEST_TOKEN, Chatter, RecordingSession

HELPER = 77
REFUSAL = "Скидку больше 50% даёт только главный админ."
BIG, OFF, SMALL, NOTICE = 901, 902, 903, 1
EDITS = {"✏️ Скидка", "✏️ На что", "✏️ Лимиты", "✏️ Срок"}


@pytest.fixture
def config() -> Settings:
    return Settings(bot_token=TEST_TOKEN, admin_ids=(ADMIN_ID, HELPER))


@pytest.fixture(autouse=True)
async def shop(sessionmaker: async_sessionmaker) -> None:
    async with sessionmaker() as session:
        for id_, code, percent, active in (
            (BIG, "BIG", 100, True),
            (OFF, "OFF", 51, False),
            (SMALL, "SMALL", 50, False),
        ):
            session.add(
                PromoCode(id=id_, code=code, percent=percent, scopes=["video"], active=active)
            )
        notice = await rules.create(Uow(session))
        notice.promo_value = 100
        await session.commit()


async def _chatter(dp, bot: Bot, user_id: int) -> Chatter:
    assert isinstance(bot.session, RecordingSession)
    chatter = Chatter(dp, bot, bot.session, user_id)
    await chatter.say("/admin")
    return chatter


@pytest.fixture
async def main(dp, bot: Bot) -> Chatter:
    return await _chatter(dp, bot, ADMIN_ID)


@pytest.fixture
async def helper(dp, bot: Bot) -> Chatter:
    return await _chatter(dp, bot, HELPER)


def _wizard(action: str, item_id: int = 0, value: str = "") -> str:
    return adm("promow", action, item_id, 1, value)


async def _state(maker: async_sessionmaker) -> list[tuple[object, ...]]:
    async with maker() as session:
        codes = await session.scalars(select(PromoCode).order_by(PromoCode.id))
        rows: list[tuple[object, ...]] = [
            (p.percent, list(p.scopes), p.max_uses, p.expires_at, p.active) for p in codes
        ]
        notice = await session.get(AutoNotice, NOTICE)
        assert notice is not None
        return [*rows, (notice.promo_value, notice.enabled, notice.audience, notice.timer)]


async def _new_code(chatter: Chatter) -> None:
    await chatter.press_data(_wizard("new"))
    await chatter.press_data(_wizard("gen"))


@pytest.mark.parametrize(
    "press",
    [
        _wizard("set", SMALL, "percent=100"),
        _wizard("set", SMALL, "percent=51"),
        _wizard("step", BIG, "percent"),
        _wizard("set", BIG, "percent=10"),
        _wizard("set", BIG, "uses=inf"),
        _wizard("set", BIG, "expiry=none"),
        _wizard("scope", BIG, "video"),
        adm("promo", "toggle", OFF),
        *(adm("notices", action, NOTICE) for action in ("toggle", "audience", "timer", "test")),
    ],
)
async def test_another_admin_is_refused_a_big_discount(
    helper: Chatter, sessionmaker: async_sessionmaker, press: str
) -> None:
    before = await _state(sessionmaker)
    await helper.press_data(press)
    assert helper.alerts()[-1] == REFUSAL
    assert await _state(sessionmaker) == before


async def test_another_admin_makes_a_code_of_at_most_half(
    helper: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _new_code(helper)
    assert "50%" in helper.buttons() and "100%" not in helper.buttons()
    await helper.press_data(_wizard("set", value="percent=100"))
    assert helper.alerts()[-1] == REFUSAL
    await helper.press_data(_wizard("ask", value="percent"))
    assert REFUSAL in helper.text()
    before = await _state(sessionmaker)
    await helper.say("51")
    await helper.say("50")
    await helper.press_data(_wizard("scopes_ok"))
    await helper.press_data(_wizard("set", value="uses=1"))
    await helper.press_data(_wizard("set", value="per_user=1"))
    await helper.press_data(_wizard("set", value="expiry=1"))
    await helper.press_data(_wizard("create"))
    made = [row for row in await _state(sessionmaker) if row not in before]
    assert [row[0] for row in made] == [50]


async def test_a_draft_with_a_big_discount_is_not_created(
    helper: Chatter, sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Made before the rule, or by somebody who is not the main admin any more."""
    monkeypatch.setattr("shop_bot.services.main_only.DISCOUNT_FOR_ALL", 100)
    await _new_code(helper)
    await helper.press_data(_wizard("set", value="percent=100"))
    monkeypatch.undo()
    before = await _state(sessionmaker)
    await helper.press_data(_wizard("create"))
    assert helper.alerts()[-1] == REFUSAL
    assert await _state(sessionmaker) == before


async def test_another_admin_reads_a_big_code_and_switches_it_off(
    helper: Chatter, main: Chatter, sessionmaker: async_sessionmaker
) -> None:
    for chatter in (helper, main):
        await chatter.press_data(adm("promo", "item", BIG))
    assert not EDITS & set(helper.buttons()) and REFUSAL in helper.text()
    assert set(main.buttons()) >= EDITS and REFUSAL not in main.text()
    await helper.press("⏸ Выключить")
    assert "▶️ Включить" not in helper.buttons()
    async with sessionmaker() as session:
        promo = await session.get(PromoCode, BIG)
    assert promo is not None and not promo.active


async def test_a_notification_gives_at_most_half_from_another_admin(
    helper: Chatter, main: Chatter, sessionmaker: async_sessionmaker
) -> None:
    async with sessionmaker() as session:
        notice = await session.get(AutoNotice, NOTICE)
        assert notice is not None
        notice.promo_value = 50
        await session.commit()
    for chatter, typed, saved in ((helper, "51", 50), (helper, "40", 40), (main, "100", 100)):
        await chatter.press_data(adm("notices", "field", NOTICE, value="promo_value"))
        assert (REFUSAL in chatter.text()) == (chatter is helper)
        await chatter.say(typed)
        assert (await _state(sessionmaker))[-1][0] == saved
    await main.press_data(adm("notices", "toggle", NOTICE))
    await helper.press_data(adm("notices", "toggle", NOTICE))
    assert (await _state(sessionmaker))[-1][1] is False


async def test_the_main_admin_gives_any_discount(
    main: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _new_code(main)
    assert "100%" in main.buttons()
    await main.press_data(_wizard("set", SMALL, "percent=100"))
    await main.press_data(adm("promo", "toggle", OFF))
    await main.press_data(_wizard("set", BIG, "uses=1"))
    big, off, small, _ = await _state(sessionmaker)
    assert (big[2], off[4], small[0]) == (1, True, 100)


async def _prize(chatter: Chatter, *said: str) -> None:
    """«➕ Приз» of the wheel, answered with these messages."""
    await chatter.press_data(adm("menu"))
    for button in ("🍀 Зона удачи", "✅ Колесо удачи", "➕ Приз"):
        await chatter.press(button)
    for text in said:
        await chatter.say(text)


@pytest.mark.parametrize("big", ["скидка 51", "купон 90"])
async def test_another_admin_puts_no_big_discount_on_the_wheel(
    helper: Chatter, main: Chatter, big: str
) -> None:
    await _prize(helper, big)
    assert REFUSAL in helper.text()
    await helper.say("скидка 50")
    await helper.say("8")
    await helper.press(next(b for b in helper.buttons() if b.startswith("Скидка 50% · вес 8")))
    await helper.press("✏️ Приз")
    assert REFUSAL in helper.text()  # told before the answer
    await helper.say(big)
    assert REFUSAL in helper.text()
    await _prize(main)
    assert REFUSAL not in main.text()
    await main.say(big)
    assert "Какой у него вес?" in main.text()
