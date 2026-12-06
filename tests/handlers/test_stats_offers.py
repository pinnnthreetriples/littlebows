"""«📊 Статистика → 🎬 Сценарии»: the newbie's offer in each scenario's block: how many got it,
how many bought anything within 7 days of it (paid, not refunded; Stars and dollars apart),
and how many used the discount."""

from datetime import UTC, datetime, timedelta

from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.discounts import PersonalDiscount
from shop_bot.db.models.invoices import Invoice
from shop_bot.db.models.scenarios import NewbieRun
from shop_bot.db.models.shop import PromoCode, PromoUse, User
from shop_bot.repos.uow import Uow
from tests.handlers.harness import Chatter

A_OFFERS = """🎁 Оффер показан 4
💳 Купили 2 (50%) · ⭐ 80 💵 $2.50
🏷 Скидку использовали 1"""


def _invoice(user_id: int, method: str, at: datetime, stars: int = 0, cents: int = 0) -> Invoice:
    return Invoice(
        user_id=user_id, kind="video", method=method, status="delivered", stars=stars,
        cents=cents, created_at=at, paid_at=at,
    )  # fmt: skip


async def seed_offers(maker: async_sessionmaker) -> None:
    """Scenario А, five newbies an hour ago: 601 bought with the discount (Stars), 602 paid
    dollars without it, 603 bought 8 days after (too late), 604 bought nothing, 605 had no offer."""
    now = datetime.now(UTC).replace(tzinfo=None)
    async with maker() as session:
        uow = Uow(session)
        scenario = (await uow.scenarios.scenarios())[0]
        start = now - timedelta(hours=1)
        for uid in range(601, 606):
            uow.add(User(id=uid, first_name="n"))
            offered = None if uid == 605 else start
            uow.add(
                NewbieRun(
                    user_id=uid, scenario_id=scenario.id, step=5, started_at=start,
                    last_play_at=start, finished_at=start, offer_at=offered,
                )
            )  # fmt: skip
        await uow.flush()
        promo = PromoCode(code="PERS601", percent=50, scopes=["video"], owner_id=601, max_uses=1)
        uow.add(promo)
        await uow.flush()
        uow.add(
            PersonalDiscount(user_id=601, promo_id=promo.id, reason="scenario", granted_at=start)
        )
        paid = _invoice(601, "stars", start + timedelta(minutes=5), stars=80)
        uow.add(paid)
        uow.add(_invoice(602, "cryptobot", start + timedelta(days=6), cents=250))
        uow.add(_invoice(603, "stars", start + timedelta(days=8), stars=500))
        uow.add(_invoice(605, "stars", start + timedelta(minutes=5), stars=900))
        await uow.flush()
        uow.add(PromoUse(promo_id=promo.id, user_id=601, invoice_id=paid.id))
        await uow.commit()


async def test_each_scenario_tells_its_offer(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await seed_offers(sessionmaker)
    await admin.say("/admin")
    await admin.press("📊 Статистика")
    await admin.press("🎬 Сценарии")
    text = admin.text()
    assert "🎬 Получили видео 5 (100%)\n" in text and A_OFFERS in text
    assert text.count("🎁 Оффер показан") == 1  # the scenarios nobody started stay short


async def test_no_offer_yet_is_one_line(admin: Chatter, sessionmaker: async_sessionmaker) -> None:
    async with sessionmaker() as session:
        uow = Uow(session)
        scenario = (await uow.scenarios.scenarios())[0]
        now = datetime.now(UTC).replace(tzinfo=None)
        uow.add(User(id=701, first_name="n"))
        uow.add(
            NewbieRun(
                user_id=701, scenario_id=scenario.id, step=1, started_at=now, last_play_at=now
            )
        )
        await uow.commit()
    await admin.say("/admin")
    await admin.press("📊 Статистика")
    await admin.press("🎬 Сценарии")
    text = admin.text()
    assert "🎁 Оффер показан 0" in text and "💳 Купили" not in text
