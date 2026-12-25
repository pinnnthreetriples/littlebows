"""«🍀 Зона удачи → 🎰 Барабаны»: the owner sets the slot game up by buttons and typed numbers."""

from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.reels import ReelPrize
from shop_bot.handlers.admin.reels_common import OFF, ON, reel_cb
from shop_bot.repos.uow import Uow
from tests.handlers.harness import Chatter
from tests.reels_setup import no_prizes, past
from tests.unit.test_reels_guard import table


@pytest.fixture(autouse=True)
async def _room(sessionmaker: async_sessionmaker) -> None:
    """A key of the secret room wins 5 stars on average, a try costs 25."""
    async with sessionmaker() as session:
        uow = Uow(session)
        await no_prizes(uow)
        await uow.wallet.set_sectors([(0, 1), (10, 1)])
        await uow.commit()


async def _open(admin: Chatter) -> None:
    await admin.say("/admin")
    await admin.press("🍀 Зона удачи")
    await admin.press("🎰 Барабаны")


async def _prizes(maker: async_sessionmaker) -> list[ReelPrize]:
    async with maker() as session:
        return await Uow(session).reels.prizes.all()


async def _add_empty(admin: Chatter) -> None:
    await admin.press("➕ Приз")
    await admin.press("Пусто")
    await admin.say("91")
    await admin.say("91")


async def _add_s1(admin: Chatter) -> None:
    await admin.press("➕ Приз")
    await admin.press("Звёзды")
    await admin.say("5")
    await admin.press("🐴 Лошадь")
    await admin.press("🐴 Лошадь ×3")
    await admin.say("9")
    await admin.say("9")


async def test_the_section_opens_empty_and_off(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _open(admin)
    assert "Барабаны — ⛔ выключены" in admin.text()
    assert "когда включена и «🎡 Игра для всех»" in admin.text()
    assert "Призов пока нет" in admin.text()
    assert "➕ Приз" in admin.buttons() and "💥 Крупный приз от: 500 ⭐" in admin.buttons()
    assert "в запасе на крупные призы: 0 ⭐" in admin.text()
    assert await _prizes(sessionmaker) == []
    await admin.press("✅ Включить")
    assert "нужен приз «Пусто»" in admin.alerts()[-1]


async def test_prizes_are_added_shown_and_the_game_is_turned_on(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _open(admin)
    await _add_empty(admin)
    await admin.press("⬅️ К барабанам")
    await _add_s1(admin)
    assert "🎰 🐴 Лошадь ×3 → 5 ⭐" in admin.text()
    await admin.press("⬅️ К барабанам")
    assert "🐴 Лошадь ×3 → 5 ⭐ · 9% / куп. 9%" in admin.buttons()
    assert "Пусто · 91% / куп. 91%" in admin.buttons()
    assert "Возвращает 1.8% цены попытки (0.4 ⭐), если всегда ловить все" in admin.text()
    assert "можно не больше 61.2%" in admin.text() and "можно не больше 25%" in admin.text()
    await admin.press("✅ Включить")
    assert "нужен купон" in admin.alerts()[-1]  # what the gears need
    await admin.press("⚙️ Шестерёнки: включены")
    assert "Шестерёнки выключены" in admin.text() and "если всегда ловить" not in admin.text()
    await admin.press("✅ Включить")
    assert "Барабаны — ✅ включены" in admin.text()
    empty_prize, small = await _prizes(sessionmaker)
    assert (empty_prize.kind, empty_prize.symbol, empty_prize.amount) == ("empty", None, 0)
    assert (small.kind, small.amount, small.symbol, small.weight) == ("stars", 5, "s1", 9)


async def test_a_refused_number_writes_nothing_and_can_be_typed_again(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _open(admin)
    await _add_empty(admin)
    await admin.press("⬅️ К барабанам")
    await admin.press("➕ Приз")
    await admin.press("Звёзды")
    await admin.say("много")
    assert "целое число" in admin.text()
    await admin.say("100000")
    await admin.press("❤️ Сердце")
    await admin.press("❤️ Сердце ×4 в 2 ряда")
    await admin.say("0")
    await admin.say("91")
    assert "а можно не больше 61%" in admin.text()
    assert len(await _prizes(sessionmaker)) == 1
    await admin.say("0")
    assert "Купленные попытки: вес 0" in admin.text()
    assert len(await _prizes(sessionmaker)) == 2


async def test_a_prize_is_changed_field_by_field(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _open(admin)
    await _add_s1(admin)
    await admin.press("✏️ Количество")
    await admin.say("4")
    assert "→ 4 ⭐" in admin.text()
    await admin.press("✏️ Вид приза")
    await admin.press("Скидка: 3 сундука")
    await admin.say("95")
    assert "от 1 до 90" in admin.text()
    await admin.say("25")
    assert "→ скидка 25%" in admin.text()
    await admin.press("✏️ Картинка")
    await admin.press("⌚ Часы")
    await admin.press("✏️ Сколько в ряд")
    await admin.press("⌚ Часы ×4")
    await admin.press("✏️ Вес")
    await admin.say("3")
    await admin.press("✏️ Вес для купленных")
    await admin.say("7")
    (one,) = await _prizes(sessionmaker)
    assert (one.kind, one.amount, one.symbol, one.length, one.rows) == (
        "discount",
        25,
        "s5",
        4,
        1,
    )
    assert (one.weight, one.paid_weight) == (3, 7)


async def test_a_taken_line_is_not_offered(admin: Chatter) -> None:
    await _open(admin)
    await _add_s1(admin)
    await admin.press("⬅️ К барабанам")
    await admin.press("➕ Приз")
    await admin.press("Видео")
    await admin.say("1")
    await admin.press("🐴 Лошадь")
    assert "🐴 Лошадь ×3" not in admin.buttons() and "🐴 Лошадь ×4" in admin.buttons()


async def test_a_prize_is_deleted_after_a_confirmation(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _open(admin)
    await _add_s1(admin)
    await admin.press("🗑 Удалить приз")
    await admin.press("Нет")
    assert len(await _prizes(sessionmaker)) == 1
    await admin.press("🗑 Удалить приз")
    await admin.press("Да, удалить")
    assert "Приз удалён" in admin.alerts()[-1]
    assert await _prizes(sessionmaker) == []


async def test_the_settings_are_typed(admin: Chatter, sessionmaker: async_sessionmaker) -> None:
    await _open(admin)
    assert "Берётся эта доля от звёзд, потраченных в барабанах" in admin.text()
    await admin.press("🏦 Доля потраченного на крупные: 50%")
    await admin.say("101")
    assert "от 0 до 100" in admin.text()
    await admin.say("40")
    assert "🏦 Доля потраченного на крупные: 40%" in admin.buttons()
    await admin.press("🎟 Выигранных попыток в день: 3")
    await admin.say("0")
    assert "🎟 Выигранных попыток в день: без лимита" in admin.buttons()
    async with sessionmaker() as session:
        settings = Uow(session).settings
        assert await settings.get("reels_fund_pct") == "40"
        assert await settings.get("reels_day_tries_cap") == "0"


async def test_a_button_of_a_switch_never_does_the_opposite(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    """Pressed on an old message, or twice: what is written on it is what is done."""
    async with sessionmaker() as session:
        uow = Uow(session)
        for one in table():
            await uow.reels.prizes.add(one)
        await uow.commit()
    await admin.say("/admin")
    for action, key in (("switch", "reels_enabled"), ("gears", "reels_gears_enabled")):
        for value, stored in ((ON, "1"), (ON, "1"), (OFF, "0"), (OFF, "0"), ("", "0"), (ON, "1")):
            await admin.press_data(reel_cb(action, value=value))
            async with sessionmaker() as session:
                assert await Uow(session).settings.get(key) == stored
    shown = "⛔ Выключить", "⚙️ Шестерёнки: включены"
    assert set(shown) <= set(admin.buttons())
    for button in shown:
        await admin.press(button)
    assert {"✅ Включить", "⚙️ Шестерёнки: выключены"} <= set(admin.buttons())


async def test_a_dollar_price_far_below_the_stars_is_warned_of(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    """A bought try gives 1.15 stars of 25 at most, 4.6%: 2.3 cents by a star of 2 cents."""
    async with sessionmaker() as session:
        uow = Uow(session)
        for one in table():
            await uow.reels.prizes.add(one)
        await uow.commit()
    for cents, warned in ((50, False), (4, False), (2, True)):
        async with sessionmaker() as session:
            uow = Uow(session)
            await uow.settings.set("game_try_price_cents", str(cents))
            await uow.commit()
        await _open(admin)
        assert ("⚠️ В долларах попытка стоит" in admin.text()) is warned
    assert "$0.02: за такую цену купленная попытка возвращает 115% (звезда — 2 ¢" in admin.text()


async def test_only_admins_reach_it(client: Chatter, sessionmaker: async_sessionmaker) -> None:
    await client.say("/start")
    await client.press_data(reel_cb("switch", value=ON))
    async with sessionmaker() as session:
        assert await Uow(session).settings.get("reels_enabled") == "0"


async def test_a_prize_free_tries_never_draw_says_so(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    async with sessionmaker() as session:
        uow = Uow(session)
        for symbol, amount in (("s1", 5), ("s2", 101), ("s6", 500)):
            await uow.reels.prizes.add(
                ReelPrize(kind="stars", amount=amount, symbol=symbol, weight=1)
            )
        await uow.commit()
        ids = [prize.id for prize in await uow.reels.prizes.all()]
    await admin.say("/admin")
    texts = []
    for prize_id in ids:
        await admin.press_data(reel_cb("item", prize_id))
        texts.append(admin.text())
    assert "не выпадет" not in texts[0]
    assert "не выпадет: он больше лимита" in texts[1]
    assert "не выпадет: он крупный" in texts[2]


async def test_the_statistics_open_and_change_their_period(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _open(admin)
    await admin.press("📊 Статистика")
    assert "Барабаны за 7 дней" in admin.text() and "Прокруток пока не было" in admin.text()
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.reels.prizes.add(
            ReelPrize(kind="stars", amount=5, symbol="s1", weight=1, paid_weight=1)
        )
        at = datetime.now(UTC).replace(tzinfo=None) - timedelta(hours=2)
        await past(uow, "stars", 5, cost=25, at=at)
        await uow.reels.spins.refused(at.strftime("%Y-%m-%d"), "no_tries")
        await uow.commit()
    await admin.press("30 дней")
    assert "Прокруток: 1, игроков: 1" in admin.text()
    assert "Факт: 5.0 ⭐ и 0.00 попытки, возвращает 20% цены." in admin.text()
    assert "План: 5.0 ⭐ и 0.00 попытки, возвращает 20% цены." in admin.text()
    assert "Звёзд заплачено за прокруты: 25." in admin.text()
    assert "• 5 ⭐: купл. 1 / 1.0" in admin.text()
    assert "Шестерёнки: вылетали 0, ни разу не использованы." in admin.text()
    assert "нет попыток 1" in admin.text()
    await admin.press("⬅️ К барабанам")
    assert "➕ Приз" in admin.buttons()
