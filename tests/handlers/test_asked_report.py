"""«📊 Статистика → 🎮 Игры → 🧾 Счета и игроки»: the screen of the invoices, the refused withdrawals,
the reminders and the blocks."""

from datetime import UTC, datetime

import pytest
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.contacts import BACK, LEFT, REMINDED, ContactMove
from shop_bot.db.models.play_draws import GameRefusal
from shop_bot.handlers.admin.asked_report import REFUSALS
from shop_bot.webapp.refusals import WITHDRAW
from tests.handlers.harness import Chatter
from tests.handlers.stats_data import TZ, add_invoice, add_play, add_user, ago, assert_short
from tests.handlers.test_stats_games import open_games

BUTTON = "🧾 Счета и игроки"


@pytest.fixture
async def seeded(sessionmaker: async_sessionmaker) -> None:
    async with sessionmaker() as s:
        for uid in (1, 2, 3):
            add_user(s, uid)
        await s.flush()
        tries = {"kind": "game_tries", "stars": 100}
        await add_invoice(s, 1, ago(minutes=9), place="wheel", **tries)
        for status in ("pending", "expired"):
            await add_invoice(s, 2, ago(minutes=8), place="wheel", status=status, **tries)
        await add_invoice(s, 1, ago(minutes=7), place="site", kind="premium", status="pending")
        await add_invoice(s, 3, ago(days=3), **tries)
        today = datetime.now(UTC).astimezone(TZ).date().isoformat()
        s.add(GameRefusal(day=today, game="withdraw", reason="below_min", count=4))
        s.add(GameRefusal(day=today, game="mines", reason="no_tries", count=7))
        s.add_all(ContactMove(user_id=uid, kind=REMINDED, at=ago(days=3)) for uid in (1, 2))
        await add_play(s, 1, ago(days=2, hours=12))
        s.add(ContactMove(user_id=2, kind=LEFT, at=ago(days=2)))
        s.add(ContactMove(user_id=3, kind=BACK, at=ago(minutes=3)))
        await s.commit()


@pytest.mark.usefixtures("seeded")
async def test_every_question_has_its_line(admin: Chatter) -> None:
    await open_games(admin, "7 дней")
    await admin.press(BUTTON)
    text, since = admin.text(), ago(days=3).replace(tzinfo=UTC).astimezone(TZ)
    assert text.startswith(
        "🧾 Счета и игроки 📅 7 дней\n\nПопросили счетов: 5, оплатили 2 (40%)\n"
        "• колесо: 3, оплатили 1 (33.3%), ⭐ 100 💵 $0\n"
    )
    assert "• сайт, 💎 премиум: 1, оплатили 0 (0%)\n" in text
    assert "• экран неизвестен: 1, оплатили 1 (100%), ⭐ 100 💵 $0" in text
    assert "Не дали вывести звёзды\n• звёзд меньше минимума: 4\n\n" in text  # no refusal of a game
    assert "бесплатной попытке: 2, после 1 из них игрок сыграл в те же сутки (50%)" in text
    assert "Заблокировали бота: 1, вернулись: 1" in text
    assert f"Эти записи есть с {since:%d.%m.%Y}." in text
    assert_short(admin)
    await admin.press("Сегодня")
    assert "Попросили счетов: 4, оплатили 1 (25%)" in admin.text()
    assert "нет таких, после которых прошли сутки" in admin.text()


async def test_an_empty_period_says_so(admin: Chatter) -> None:
    await open_games(admin, "Всего")
    await admin.press(BUTTON)
    text = admin.text()
    assert text.startswith("🧾 Счета и игроки 📅 30 дней")
    assert "Счетов за этот период не просили." in text and "отказов не было" in text
    assert "записей пока нет" in text


@pytest.mark.usefixtures("seeded")
async def test_it_leads_to_the_funnel_the_journal_and_back(admin: Chatter) -> None:
    for link, title in (("📈 Воронка", "Воронка"), ("📒 Журнал", "Журнал"), ("⬅️ Назад", "🎮 Игры")):
        await open_games(admin, "7 дней")
        await admin.press(BUTTON)
        await admin.press(link)
        assert title in admin.text()


def test_every_refusal_of_a_withdrawal_has_words() -> None:
    assert {word for word, _ in WITHDRAW.values()} | {"refused", "failed"} == set(REFUSALS)
