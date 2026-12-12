"""«🌐 Сайт» of the statistics on seeded data: every step of the site's funnel, the periods, the
shares (none over an empty step) and the screen's exact text."""

import time
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from shop_bot.db.models.games import GamePlay
from shop_bot.db.models.web_chat import SiteOpens, WebAccess, WebGuest
from shop_bot.handlers.admin import stats_site
from shop_bot.handlers.admin.stats_site import SiteFunnel, share, site_text
from shop_bot.repos.stats import Money
from shop_bot.services.identity import GUEST_MIN
from shop_bot.services.site_visits import Online
from tests.handlers.harness import Chatter
from tests.handlers.stats_data import TZ, add_invoice, add_user, ago

G1, G2, G3, G4 = (GUEST_MIN + n for n in range(1, 5))
TODAY = """🌐 Сайт 📅 Сегодня

👀 Открыли сайт 10
▶️ Нажали «Начать» 2 (20%)
🔑 Вошли кодом 1
🎮 Играли 2 (67%)
✈️ Перешли в Telegram 1 (50%)
💰 Купили 1 (50%) ⭐ 100 💵 $0

🟢 Сейчас на сайте 2"""
WEEK = """👀 Открыли сайт 15
▶️ Нажали «Начать» 3 (20%)
🔑 Вошли кодом 2
🎮 Играли 3 (60%)
✈️ Перешли в Telegram 2 (67%)
💰 Купили 3 (75%) ⭐ 220 💵 $0"""
MONTH = """👀 Открыли сайт 22
▶️ Нажали «Начать» 4 (18%)
🔑 Вошли кодом 2
🎮 Играли 4 (67%)
✈️ Перешли в Telegram 2 (50%)
💰 Купили 3 (75%) ⭐ 220 💵 $3"""


@pytest.fixture(autouse=True)
def online(monkeypatch: pytest.MonkeyPatch) -> Online:
    """Two accounts on the site now, one gone for longer than the screen looks back."""
    found = Online()
    found.seen(1)
    found.opened(2)
    found.seen(3, now=time.monotonic() - 3600)
    monkeypatch.setattr(stats_site, "ONLINE", found)
    return found


def _day(back: int) -> str:
    return (datetime.now(UTC).astimezone(TZ).date() - timedelta(days=back)).isoformat()


def _play(uid: int, at: datetime, site: bool = True) -> GamePlay:
    return GamePlay(
        user_id=uid, game_id=1, free=False, request_id=f"p{uid}{at}", site=site, created_at=at
    )


async def _guests(session: AsyncSession) -> None:
    """G1 stays a guest; G2 went to Telegram (101) today, G3 and G4 to 102: G4 before the time
    of the move was kept, so it counts by the day it came."""
    session.add_all(
        [
            WebGuest(id=G1, created_at=ago(minutes=5)),
            WebGuest(id=G2, created_at=ago(minutes=5), merged_into=101, merged_at=ago(minutes=4)),
            WebGuest(id=G3, created_at=ago(days=3), merged_into=102, merged_at=ago(days=3)),
            WebGuest(id=G4, created_at=ago(days=20), merged_into=102),
            # 103 signed in today, 104 five days ago; 105 never signed in; a guest is no Telegram user.
            WebAccess(user_id=103, created_at=ago(days=10), last_login_at=ago(minutes=3)),
            WebAccess(user_id=104, created_at=ago(days=6), last_login_at=ago(days=5)),
            WebAccess(user_id=105, created_at=ago(days=6)),
            WebAccess(user_id=G1, created_at=ago(minutes=5), last_login_at=ago(minutes=5)),
        ]
    )


async def _payments(session: AsyncSession) -> None:
    """What the site accounts paid, and what is not theirs or not from the site."""
    await add_invoice(session, 101, ago(minutes=1), stars=100)
    await add_invoice(session, 102, ago(days=2), stars=50)
    await add_invoice(session, 102, ago(days=10), method="cryptobot", cents=300)
    await add_invoice(session, 103, ago(days=1), stars=70)
    await add_invoice(session, 103, ago(days=15), stars=999)  # before it came to the site
    await add_invoice(session, 104, ago(days=1), stars=999, status="pending")
    await add_invoice(session, 104, ago(days=1), stars=0, method="promo")
    await add_invoice(session, 999, ago(minutes=1), stars=500)  # never on the site


async def seed(maker: async_sessionmaker) -> None:
    async with maker() as session:
        for uid in (G1, 101, 102, 103, 104, 105, 999):
            add_user(session, uid)
        await session.flush()
        session.add_all(
            [SiteOpens(day=_day(n), visitors=v) for n, v in ((0, 10), (3, 5), (20, 7), (40, 100))]
        )
        await _guests(session)
        session.add_all(
            [
                _play(G1, ago(minutes=2)),
                _play(101, ago(minutes=2)),
                _play(103, ago(days=2)),
                _play(102, ago(days=25)),
                _play(104, ago(minutes=2), site=False),  # in Telegram
            ]
        )
        await _payments(session)
        await session.commit()


async def _open(admin: Chatter) -> None:
    await admin.say("/admin")
    await admin.press("📊 Статистика")
    await admin.press("🌐 Сайт")


async def test_every_step_of_every_period(admin: Chatter, sessionmaker: async_sessionmaker) -> None:
    await seed(sessionmaker)
    await _open(admin)
    assert admin.text() == TODAY
    rows = [[b.text for b in row] for row in admin.markup().inline_keyboard]
    assert rows == [["✅ Сегодня", "7 дней", "30 дней"], ["⬅️ Назад", "🏠 Админка"]]
    back = admin.markup().inline_keyboard[1][0]
    assert back.style == "danger"
    await admin.press("7 дней")
    assert admin.text() == f"🌐 Сайт 📅 7 дней\n\n{WEEK}\n\n🟢 Сейчас на сайте 2"
    await admin.press("30 дней")
    assert admin.text() == f"🌐 Сайт 📅 30 дней\n\n{MONTH}\n\n🟢 Сейчас на сайте 2"
    await admin.press("⬅️ Назад")
    assert "📊 Статистика" in admin.text() and "✅ 30 дней" in admin.buttons()


async def test_an_empty_site_shows_zeros_without_shares(admin: Chatter) -> None:
    await _open(admin)
    lines = admin.text().splitlines()
    assert "▶️ Нажали «Начать» 0" in lines and "🎮 Играли 0" in lines
    assert "💰 Купили 0 ⭐ 0 💵 $0" in lines and "%" not in admin.text()


def test_shares_round_and_skip_an_empty_step() -> None:
    assert (share(1, 3), share(2, 3), share(0, 5), share(3, 0), share(5, 2)) == (
        " (33%)",
        " (67%)",
        " (0%)",
        "",
        " (250%)",
    )
    text = site_text("d7", SiteFunnel(opened=0, guests=4, buyers=1, paid=Money(5, 250)))
    assert "▶️ Нажали «Начать» 4\n" in text and "💰 Купили 1 ⭐ 5 💵 $2.50" in text
    assert "·" not in text
