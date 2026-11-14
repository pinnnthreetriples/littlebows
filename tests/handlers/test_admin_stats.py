"""«📊 Статистика» on seeded data: users, revenue by goods and period, videos, plays, promo uses."""

from datetime import UTC, datetime, timedelta

from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.games import GamePlay
from shop_bot.db.models.invoices import Invoice
from shop_bot.db.models.shop import PromoCode, PromoUse, StarsPayment, User
from shop_bot.db.models.videos import VideoIssue, VideoLink
from tests.handlers.harness import Chatter
from tests.handlers.stats_data import assert_short


def _ago(**delta: float) -> datetime:
    return datetime.now(UTC).replace(tzinfo=None) - timedelta(**delta)


def _invoice(kind: str, method: str, when: datetime, *, stars=0, cents=0, status="delivered"):
    return Invoice(
        user_id=1,
        kind=kind,
        item=1,
        method=method,
        status=status,
        stars=stars,
        cents=cents,
        created_at=when,
        paid_at=when,
    )


async def seed(maker: async_sessionmaker) -> None:
    async with maker() as session:
        session.add_all(
            [
                User(id=1, first_name="Сегодня", created_at=_ago(minutes=1), source="vk"),
                User(id=2, first_name="Три дня", created_at=_ago(days=3), source="vk"),
                User(id=3, first_name="Двадцать", created_at=_ago(days=20)),
                User(id=4, first_name="Давно", created_at=_ago(days=100)),
            ]
        )
        await session.flush()
        session.add_all(
            [
                _invoice("video", "stars", _ago(minutes=1), stars=80),
                _invoice("video", "cryptobot", _ago(days=2), cents=100, status="paid"),
                _invoice("full_access", "stars", _ago(days=10), stars=500),
                _invoice("game_tries", "cryptobot", _ago(days=40), cents=250),
                _invoice("video", "stars", _ago(minutes=2), stars=999, status="refunded"),
                _invoice("video", "stars", _ago(minutes=3), stars=999, status="pending"),
                _invoice("video", "promo", _ago(minutes=4), stars=0, cents=0),
            ]
        )
        link = VideoLink(url="https://mega.nz/x")
        promo = PromoCode(code="SALE", percent=10, scopes=["video"])
        session.add_all([link, promo])
        await session.flush()
        session.add_all(
            [
                VideoIssue(user_id=1, link_id=link.id, created_at=_ago(minutes=1)),
                VideoIssue(user_id=2, link_id=link.id, created_at=_ago(days=20)),
                PromoUse(promo_id=promo.id, user_id=1, used_at=_ago(days=2)),
            ]
        )
        for n, (free, when) in enumerate(
            [(True, _ago(minutes=1)), (False, _ago(days=2)), (True, _ago(days=2))], start=1
        ):
            session.add(
                GamePlay(
                    user_id=1 if n < 3 else 3,
                    game_id=1,
                    free=free,
                    day=f"d{n}" if free else None,
                    request_id=f"r{n}",
                    created_at=when,
                )
            )
        await session.commit()


async def test_the_screen_shows_people_revenue_and_the_sections(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await seed(sessionmaker)
    await admin.say("/admin")
    await admin.press("📊 Статистика")
    text = admin.text()
    assert "👥 Пользователей 4" in text
    # One line a period: the new people and the money, signs for the words.
    assert "📅 Сегодня 🆕 1 💰 ⭐ 80 💵 $0" in text
    assert "📅 7 дней 🆕 2 💰 ⭐ 80 💵 $1" in text
    assert "📅 30 дней 🆕 3 💰 ⭐ 580 💵 $1" in text
    assert "📅 Всего 💰 ⭐ 580 💵 $3.50" in text
    assert "🆕 новые 💰 выручка" in text
    assert "👇 Подробности 📅 Сегодня" in text
    assert "🔗 Откуда пришли vk ×2" in text and "🔗 Метка в ссылке t.me/" in text
    assert "·" not in text and "Пользователей:" not in text
    # The numbers of the period are on the buttons that open the sections.
    buttons = admin.buttons()
    for label in ("💰 Выручка ⭐ 80 💵 $0", "🎬 Видео 1", "🎮 Игры 1", "👥 Новые 1"):
        assert label in buttons
    assert "🔥 Активные 1" in buttons and "🏷 Промокоды 0" in buttons
    assert "✅ Сегодня" in buttons and "🏠 Админка" in buttons and "🔄 Обновить" in buttons
    assert not any("·" in label for label in buttons)
    assert_short(admin)


async def test_the_period_buttons_change_the_numbers_and_stay_when_a_section_opens(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await seed(sessionmaker)
    await admin.say("/admin")
    await admin.press("📊 Статистика")
    await admin.press("7 дней")
    assert "👇 Подробности 📅 7 дней" in admin.text() and "✅ 7 дней" in admin.buttons()
    assert "🎬 Видео 1" in admin.buttons() and "💰 Выручка ⭐ 80 💵 $1" in admin.buttons()
    assert "🎮 Игры 3" in admin.buttons() and "🏷 Промокоды 1" in admin.buttons()
    await admin.press("Всего")
    buttons = admin.buttons()
    assert "💰 Выручка ⭐ 580 💵 $3.50" in buttons and "🎬 Видео 2" in buttons
    assert "🎮 Игры 3" in buttons and "🔥 Активные 2" in buttons  # users 1 and 3
    # The people and revenue blocks above do not move with the period.
    assert "📅 Всего 💰 ⭐ 580 💵 $3.50" in admin.text() and "📅 Сегодня 🆕 1" in admin.text()
    await admin.press("🎬 Видео")
    assert "Выдано видео 📅 Всего" in admin.text() and "📅 Период: Всего" in admin.buttons()
    await admin.press("⬅️ Назад")
    assert "✅ Всего" in admin.buttons() and "🎬 Видео 2" in admin.buttons()


async def test_an_empty_database_shows_zeros(admin: Chatter) -> None:
    await admin.say("/admin")
    await admin.press("📊 Статистика")
    assert "👥 Пользователей 0" in admin.text() and "📅 Всего 💰 ⭐ 0 💵 $0" in admin.text()
    for label in (
        "🎬 Видео 0",
        "🎮 Игры 0",
        "👥 Новые 0",
        "🔥 Активные 0",
        "🏷 Промокоды 0",
    ):
        assert label in admin.buttons()


async def test_refunded_stars_are_listed_apart_and_left_out_of_the_revenue(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    async with sessionmaker() as session:
        session.add(User(id=1, first_name="Покупатель"))
        await session.flush()
        gone = _invoice("video", "stars", _ago(minutes=1), stars=160)
        gone.stars_charge_id = "ch-gone"
        session.add_all([gone, _invoice("video", "stars", _ago(minutes=2), stars=80)])
        await session.flush()
        session.add(
            StarsPayment(
                charge_id="ch-gone",
                payload=f"inv-{gone.id}",
                currency="XTR",
                total_amount=160,
                status="refunded",
                invoice_id=gone.id,
            )
        )
        await session.commit()
    await admin.say("/admin")
    await admin.press("📊 Статистика")
    assert "📅 Сегодня 🆕 1 💰 ⭐ 80 💵 $0" in admin.text()
    await admin.press("💰 Выручка")
    assert "↩️ Возвращено Stars (не в выручке) ⭐ 160" in admin.text()
