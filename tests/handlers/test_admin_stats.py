"""«📊 Статистика» on seeded data: users, revenue by goods and period, videos, plays, promo uses."""

from datetime import UTC, datetime, timedelta

from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.games import GamePlay
from shop_bot.db.models.invoices import Invoice
from shop_bot.db.models.shop import PromoCode, PromoUse, StarsPayment, User
from shop_bot.db.models.videos import VideoIssue, VideoLink
from tests.handlers.harness import Chatter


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


async def test_the_screen_shows_people_revenue_and_the_period(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await seed(sessionmaker)
    await admin.say("/admin")
    await admin.press("📊 Статистика")
    text = admin.text()
    assert "👥 Пользователей: 4" in text
    assert "Новых: сегодня 1 · 7 дней 2 · 30 дней 3" in text
    assert "Сегодня: ⭐ 80 · $0" in text
    assert "7 дней: ⭐ 80 · $1" in text
    assert "30 дней: ⭐ 580 · $1" in text
    assert "Всего: ⭐ 580 · $3.50" in text
    assert "За период «Сегодня»" in text
    assert "🎬 Видео: ⭐ 80 · $0" in text and "💎 Полный доступ: ⭐ 0 · $0" in text
    assert "🎬 Выдано видео: 1" in text
    assert "🎮 Игр: 1 (бесплатных 1, за попытки 0)" in text
    assert "🏷 Использовано промокодов: 0" in text
    assert "Откуда пришли: vk — 2" in text
    assert "✅ Сегодня" in admin.buttons() and "🏠 Админка" in admin.buttons()


async def test_the_period_buttons_change_the_lower_block(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await seed(sessionmaker)
    await admin.say("/admin")
    await admin.press("📊 Статистика")
    await admin.press("7 дней")
    text = admin.text()
    assert "За период «7 дней»" in text and "✅ 7 дней" in admin.buttons()
    assert "🎬 Видео: ⭐ 80 · $1" in text
    assert "🎮 Игр: 3 (бесплатных 2, за попытки 1)" in text
    assert "🏷 Использовано промокодов: 1" in text
    await admin.press("Всего")
    text = admin.text()
    assert "🍀 Попытки: ⭐ 0 · $2.50" in text and "💎 Полный доступ: ⭐ 500 · $0" in text
    assert "🎬 Выдано видео: 2" in text and "🎮 Игр: 3 (бесплатных 2, за попытки 1)" in text
    assert "🔥 Активных (играли или платили): 2" in text  # users 1 (paid, played) and 3 (played)
    # The people and revenue blocks above do not move with the period.
    assert "Всего: ⭐ 580 · $3.50" in text and "Новых: сегодня 1" in text


async def test_an_empty_database_shows_zeros(admin: Chatter) -> None:
    await admin.say("/admin")
    await admin.press("📊 Статистика")
    assert "👥 Пользователей: 0" in admin.text()
    assert (
        "Всего: ⭐ 0 · $0" in admin.text()
        and "🎮 Игр: 0 (бесплатных 0, за попытки 0)" in admin.text()
    )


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
    assert "Сегодня: ⭐ 80 · $0" in admin.text()
    assert "↩️ Возвращено Stars (не в выручке): ⭐ 160" in admin.text()
