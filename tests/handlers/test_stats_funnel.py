"""«📊 Статистика → 📈 Воронка»: the Telegram people who came in the period and what they did
since, against the period before; a Discord user, a promo invoice and a refund do not count."""

from datetime import UTC, datetime, timedelta

from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.shop import StarsPayment
from shop_bot.handlers.admin.common import adm
from shop_bot.handlers.admin.stats import midnight
from shop_bot.services.identity import DISCORD_MIN
from tests.handlers.harness import Chatter
from tests.handlers.stats_data import add_invoice, add_play, add_user, assert_short

YESTERDAY_TEXT = """📈 Воронка Telegram 📅 Вчера
Пришли — нажали /start в этот период

👥 Пришли 6
🎮 Бесплатная попытка 1 (17%) ▼33
🎁 Играли бонусными 1 (17%) ▼33
🎟 Играли купленными 1 (17%) ▲17
🧾 Открыли счёт 3 (50%) ▲50
💵 Оплатили 1 (17%) ▲17
   🎬 видео 1 🍀 попытки 1

🔁 Вернулись на след. день ещё рано
📅 Вернулись за неделю ещё рано
🚫 Заблокировали бота 1 (17%)

▲▼ в п.п. к позавчера, свежие пришедшие ещё дозревают
🚫 — бот не смог им написать в последний раз"""


def day(config: Settings, back: int, hour: int = 10) -> datetime:
    """`hour` o'clock of the shop day `back` days before today, naive UTC."""
    today = datetime.now(UTC).astimezone(config.tz).date()
    return midnight(today - timedelta(days=back), config.tz) + timedelta(hours=hour)


async def seed_yesterday(s: AsyncSession, at: datetime) -> None:
    """Six Telegram people came yesterday, and one Discord user who does not count."""
    add_user(s, 101, "free", blocked=True, created_at=at)
    await add_play(s, 101, at)
    add_user(s, 102, "bonus", created_at=at)
    await add_play(s, 102, at, free=False)  # a won try: «bonus»
    await add_invoice(s, 102, at, status="expired")  # opened, never paid
    add_user(s, 103, "buyer", created_at=at)
    play = await add_play(s, 103, at, free=False)
    play.source = "bought"
    await add_invoice(s, 103, at, kind="game_tries", stars=50)
    await add_invoice(s, 103, at, method="cryptobot", cents=250)
    add_user(s, 104, "refund", created_at=at)
    await add_invoice(s, 104, at, stars=80, stars_charge_id="ch1")
    refund = {"payload": "p", "currency": "XTR", "total_amount": 80, "status": "refunded"}
    s.add(StarsPayment(charge_id="ch1", **refund))
    add_user(s, 105, "promo", created_at=at)
    await add_invoice(s, 105, at, method="promo")  # free: neither opened nor paid
    add_user(s, 106, "idle", created_at=at)
    add_user(s, DISCORD_MIN + 1, "dc", platform="dc", created_at=at)
    await add_play(s, DISCORD_MIN + 1, at)


async def seed(maker: async_sessionmaker, config: Settings) -> None:
    """Two came the day before yesterday: one played then and came back yesterday."""
    async with maker() as s:
        await seed_yesterday(s, day(config, 1))
        before = day(config, 2)
        add_user(s, 201, "early", created_at=before)
        await add_play(s, 201, before)
        await add_play(s, 201, day(config, 1, 12), free=False)
        add_user(s, 202, "quiet", created_at=before)
        await s.commit()


def rows(admin: Chatter) -> list[list[str]]:
    return [[b.text for b in row] for row in admin.markup().inline_keyboard]


async def open_funnel(admin: Chatter, period: str) -> None:
    await admin.say("/admin")
    await admin.press("📊 Статистика")
    await admin.press(period)
    assert ["📈 Воронка"] in rows(admin)
    await admin.press("📈 Воронка")


async def test_yesterday_funnel_against_the_day_before(
    admin: Chatter, sessionmaker: async_sessionmaker, config: Settings
) -> None:
    await seed(sessionmaker, config)
    await open_funnel(admin, "Вчера")
    assert admin.text() == YESTERDAY_TEXT
    assert rows(admin) == [
        ["🎮 1", "🎁 1", "🎟 1"],
        ["🧾 3", "💵 1"],
        ["🔁 0", "📅 0", "🚫 1"],
        ["Сегодня", "✅ Вчера"],
        ["7 дней", "30 дней", "Всего"],
        ["🔄 Обновить"],
        ["⬅️ Назад", "🏠 Админка"],
    ]
    assert_short(admin)
    await admin.press("⬅️ Назад")
    assert "👇 Подробности 📅 Вчера" in admin.text()


async def test_a_week_counts_the_next_day_of_those_whose_next_day_has_ended(
    admin: Chatter, sessionmaker: async_sessionmaker, config: Settings
) -> None:
    await seed(sessionmaker, config)
    await open_funnel(admin, "7 дней")
    text = admin.text()
    assert "👥 Пришли 8" in text
    assert "🔁 Вернулись на след. день 1 из 2 (50%)" in text
    assert "📅 Вернулись за неделю ещё рано" in text
    # nobody came in the 7 days before: no arrows and no legend of them
    assert "▲" not in text and "▼" not in text and " =" not in text
    assert_short(admin)


async def test_all_time_has_no_comparison_and_an_empty_period_has_no_shares(
    admin: Chatter, sessionmaker: async_sessionmaker, config: Settings
) -> None:
    await seed(sessionmaker, config)
    await open_funnel(admin, "Всего")
    assert "▲▼" not in admin.text() and "🚫 —" in admin.text()
    await admin.press_data(adm("st_fun", value="d30"))
    assert "👥 Пришли" in admin.text() and "✅ 30 дней" in admin.buttons()
    await admin.press_data(adm("st_fun", value="??"))  # a stale value falls back to today
    assert "📅 Сегодня" in admin.text()
