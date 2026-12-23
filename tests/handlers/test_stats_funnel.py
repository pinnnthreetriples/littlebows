"""«📊 Статистика → 📈 Воронка»: the Telegram people who came in the period and what they did
since, against the period before; a promo invoice and a refund do not count."""

from datetime import UTC, datetime, timedelta

from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.content import Setting
from shop_bot.db.models.shop import StarsPayment
from shop_bot.db.models.visits import SectionVisit
from shop_bot.handlers.admin.common import adm
from shop_bot.handlers.admin.stats import midnight
from shop_bot.repos.uow import Uow
from shop_bot.services.funnel import local_day
from shop_bot.services.seed_data import VISITS_SINCE
from tests.handlers.harness import Chatter
from tests.handlers.stats_data import add_invoice, add_play, add_user, assert_short

YESTERDAY_TEXT = """📈 Воронка Telegram 📅 Вчера
Пришли — нажали /start в этот период

👥 Пришли 6

Куда зашли
🎬 Купить видео 3 (50%)
🍀 Зона удачи 2 (33%)
💎 Полный доступ 1 (17%)
💤 Никуда 2 (33%)
Заходы считаются с {since}

🎮 Бесплатная попытка 1 (17%) ▼33
🎁 Играли бонусными 1 (17%) ▼33
🎟 Играли купленными 1 (17%) ▲17
🧾 Открыли счёт 3 (50%) ▲50
💵 Оплатили 1 (17%) ▲17
   🎬 видео 1 🍀 попытки 1

🔁 Вернулись на след. день ещё рано
👣 Хотя бы зашли на след. день ещё рано
📅 Вернулись за неделю ещё рано
👟 Хотя бы зашли за неделю ещё рано
🚫 Заблокировали бота 1 (17%)

▲▼ в п.п. к позавчера, свежие пришедшие ещё дозревают
🔁 📅 — играли или платили, 👣 👟 — хотя бы открыли бота, игру или сайт
👣 👟 считаются с {today}, раньше данных нет
🚫 — бот не смог им написать в последний раз"""


def day(config: Settings, back: int, hour: int = 10) -> datetime:
    """`hour` o'clock of the shop day `back` days before today, naive UTC."""
    today = datetime.now(UTC).astimezone(config.tz).date()
    return midnight(today - timedelta(days=back), config.tz) + timedelta(hours=hour)


# 3 opened the videos, 2 the games, 1 the full access; 105 and 106 went nowhere.
VISITS_YESTERDAY = (
    (101, "videos"),
    (102, "videos"),
    (102, "games"),
    (103, "games"),
    (103, "full_access"),
    (104, "videos"),
)


async def seed_yesterday(s: AsyncSession, at: datetime) -> None:
    """Six people came yesterday."""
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
    for uid, section in VISITS_YESTERDAY:
        s.add(SectionVisit(user_id=uid, section=section))


async def seed(maker: async_sessionmaker, config: Settings) -> None:
    """Two came the day before yesterday: one played then and came back yesterday."""
    async with maker() as s:
        await seed_yesterday(s, day(config, 1))
        before = day(config, 2)
        add_user(s, 201, "early", created_at=before)
        await add_play(s, 201, before)
        await add_play(s, 201, day(config, 1, 12), free=False)
        add_user(s, 202, "quiet", created_at=before)
        s.add(SectionVisit(user_id=201, section="videos"))
        await s.commit()


async def track(maker: async_sessionmaker, config: Settings, since: datetime) -> str:
    """The tracking began at `since`; returns its date as the screen writes it, «06.12»."""
    async with maker() as s:
        uow = Uow(s)
        await uow.settings.set(VISITS_SINCE, since.isoformat())
        await uow.commit()
    return local_day(since, config.tz).strftime("%d.%m")


def rows(admin: Chatter) -> list[list[str]]:
    return [[b.text for b in row] for row in admin.markup().inline_keyboard]


async def open_funnel(admin: Chatter, period: str) -> None:
    await admin.say("/admin")
    await admin.press("📊 Статистика")
    await admin.press(period)
    assert ["📈 Воронка", "🎬 Сценарии"] in rows(admin)
    await admin.press("📈 Воронка")


async def test_yesterday_funnel_against_the_day_before(
    admin: Chatter, sessionmaker: async_sessionmaker, config: Settings
) -> None:
    await seed(sessionmaker, config)
    since = await track(sessionmaker, config, day(config, 1, 12))
    await open_funnel(admin, "Вчера")
    # the day before began before the tracking did: its zeros are not real, so no arrows there
    today = day(config, 0).strftime("%d.%m.%Y")  # the visits of the day are known since the seed
    assert admin.text() == YESTERDAY_TEXT.format(since=since, today=today)
    assert rows(admin) == [
        ["🎬 3", "🍀 2", "💎 1", "💤 2"],
        ["🎮 1", "🎁 1", "🎟 1"],
        ["🧾 3", "💵 1"],
        ["🔁 0", "📅 0", "🚫 1"],
        ["👣 0", "👟 0"],
        ["Сегодня", "✅ Вчера"],
        ["7 дней", "30 дней", "Всего"],
        ["🔄 Обновить", "📄 Текстом"],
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


async def test_visit_arrows_and_no_note_once_both_periods_are_tracked(
    admin: Chatter, sessionmaker: async_sessionmaker, config: Settings
) -> None:
    await seed(sessionmaker, config)
    await track(sessionmaker, config, day(config, 10))
    await open_funnel(admin, "Вчера")
    block = admin.text().split("\n\n")[2]
    assert block == (
        "Куда зашли\n🎬 Купить видео 3 (50%) =\n🍀 Зона удачи 2 (33%) ▲33\n"
        "💎 Полный доступ 1 (17%) ▲17\n💤 Никуда 2 (33%) ▼17"
    )
    assert_short(admin)


async def test_all_time_always_notes_when_tracking_began_and_no_setting_no_note(
    admin: Chatter, sessionmaker: async_sessionmaker, config: Settings
) -> None:
    await seed(sessionmaker, config)
    since = await track(sessionmaker, config, day(config, 10))
    await open_funnel(admin, "Всего")
    assert f"💤 Никуда 3 (38%)\nЗаходы считаются с {since}\n" in admin.text()
    async with sessionmaker() as s:
        row = await s.get(Setting, VISITS_SINCE)
        assert row is not None
        await s.delete(row)
        await s.commit()
    await admin.press("🔄 Обновить")
    assert "Заходы считаются" not in admin.text() and "💤 Никуда 3 (38%)" in admin.text()


async def test_an_empty_period_shows_dashes_in_the_visits_block(admin: Chatter) -> None:
    await open_funnel(admin, "Вчера")
    block = "Куда зашли\n🎬 Купить видео —\n🍀 Зона удачи —\n💎 Полный доступ —\n💤 Никуда —"
    assert block in admin.text()
