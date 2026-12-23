"""The owner's numbers are the players' alone: an admin (of .env or added in the bot) only checks the
shop. Every screen with numbers is opened three times: with one player, after the admins did all a
player can do (nothing changes, on the picture either), after a second player did the same (it does)."""

import pytest
from aiogram import Bot
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.discounts import WonDiscount
from shop_bot.db.models.room import RoomSpin
from shop_bot.db.models.sale import SaleChest
from shop_bot.db.models.scenarios import NewbieChest, NewbieRun
from shop_bot.db.models.shop import PromoCode, PromoUse
from shop_bot.db.models.tariffs import FullAccessTariff, TariffPurchase
from shop_bot.db.models.videos import VideoLink
from shop_bot.db.models.web_chat import WebAccess, WebGuest
from shop_bot.handlers.admin import menu
from shop_bot.handlers.admin.common import SECTIONS
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.repos.day_visits import PLACES
from shop_bot.repos.uow import Uow
from shop_bot.services import uploads
from shop_bot.services.cards.model import Card
from shop_bot.services.identity import GUEST_MIN
from tests.handlers.direct_ctx import direct
from tests.handlers.harness import ADMIN_ID
from tests.handlers.stats_data import (
    add_invoice,
    add_links,
    add_order,
    add_play,
    add_user,
    add_visit,
    ago,
)

ADDED = 43  # an admin of the table `admins`
PLAYER, SECOND = 1, 2

# (section, action, value) of every screen that counts people, plays or money
SCREENS = [
    *[("stats", "list", period) for period in ("today", "d7", "all")],
    *[(s, "list", "all") for s in ("st_cash", "st_vid", "st_game", "st_new", "st_promo", "st_act")],
    ("st_game", "kind", "all"),
    *[("st_came", "list", period) for period in ("today", "d7", "all")],
    *[(s, "list", "d7") for s in ("st_fun", "st_fwho", "st_site", "st_scn")],
    ("games", "item", ""),
    ("videos", "list", ""),
    ("tariffs", "item", ""),
    ("tariffs", "buys", ""),
]


async def everything(session: AsyncSession, uid: int) -> None:
    """All that a person can leave in the numbers, a few minutes ago."""
    at = ago(minutes=5)
    add_user(session, uid, f"user{uid}", f"Name{uid}", source="vk_ad", created_at=at)
    await session.flush()
    for place in PLACES:
        add_visit(session, uid, at, place)
    links = list(await session.scalars(select(VideoLink).order_by(VideoLink.id).limit(2)))
    order = await add_order(session, uid, "video", links[:1], at, delivery="sent")
    order.total_cents = 100
    premium = await add_order(session, uid, "premium", links[1:], at)
    premium.total_cents = 700
    await add_invoice(session, uid, at, stars=80, order=order)
    await add_invoice(session, uid, at, kind="game_tries", method="cryptobot", cents=250, item=5)
    free = await add_play(session, uid, at, videos=1)
    paid = await add_play(session, uid, at, free=False, tries=2)
    promo = PromoCode(code=f"CODE{uid}", percent=25, uses=1, owner_id=uid)
    scenario = (await Uow(session).scenarios.scenarios())[0]
    tariff = await session.get(FullAccessTariff, 1)
    assert tariff is not None
    session.add(promo)
    await session.flush()
    session.add_all(
        [
            PromoUse(promo_id=promo.id, user_id=uid, used_at=at),
            WonDiscount(user_id=uid, promo_id=promo.id, game_id=1, percent=25, won_at=at),
            NewbieRun(
                user_id=uid,
                scenario_id=scenario.id,
                step=2,
                started_at=at,
                last_play_at=at,
                offer_at=at,
            ),
            NewbieChest(
                play_id=free.id, user_id=uid, price=40, outcome="all", paid=40, created_at=at
            ),
            SaleChest(
                play_id=paid.id,
                user_id=uid,
                percent=50,
                price=30,
                unit=60,
                state="done",
                created_at=at,
            ),
            RoomSpin(user_id=uid, request_id=f"room{uid}", prize_id=1, stars=150, created_at=at),
            WebAccess(user_id=uid, created_at=at, last_login_at=at),
            WebGuest(id=GUEST_MIN + uid, merged_into=uid, created_at=at, merged_at=at),
            TariffPurchase(
                user_id=uid,
                tariff_id=tariff.id,
                tariff_name="T",
                url="https://example.test/t",
                method="stars",
                cents=0,
                stars=90,
                created_at=at,
            ),
        ]
    )
    await session.flush()


@pytest.fixture
async def shop(sessionmaker: async_sessionmaker) -> async_sessionmaker:
    """One player, and an admin added in the bot who has done nothing yet."""
    async with sessionmaker() as session:
        if await session.get(FullAccessTariff, 1) is None:
            session.add(FullAccessTariff(id=1, name="T", url="https://example.test/t"))
            await session.flush()
        await add_links(session, 2)  # the archive is the same for all
        await everything(session, PLAYER)
        await Uow(session).admins.add(ADDED, ADMIN_ID)
        await session.commit()
    return sessionmaker


async def add(maker: async_sessionmaker, *people: int) -> None:
    async with maker() as session:
        for uid in people:
            await everything(session, uid)
        await session.commit()


@pytest.mark.parametrize(("section", "action", "value"), SCREENS)
async def test_a_screen_counts_the_players_and_not_the_admins(
    shop: async_sessionmaker,
    config: Settings,
    bot: Bot,
    drawn: list[Card],
    section: str,
    action: str,
    value: str,
) -> None:
    async def seen() -> tuple[str, list[str], list[Card]]:
        uploads.forget_all()  # or the same picture is not drawn again
        drawn.clear()
        data = AdmCb(section=section, action=action, item_id=1, page=1, value=value)
        async with direct(shop, config, bot) as ctx:
            screen = await SECTIONS[section](ctx, data)
        assert screen is not None
        return screen.text, [b.text for row in screen.rows for b in row], list(drawn)

    alone = await seen()
    await add(shop, ADMIN_ID, ADDED)
    assert await seen() == alone
    await add(shop, SECOND)
    assert await seen() != alone


async def test_the_list_of_games_counts_their_plays(
    shop: async_sessionmaker, config: Settings, bot: Bot
) -> None:
    """The limits above the list are another matter: an admin's play does spend them."""
    await add(shop, ADMIN_ID, ADDED, SECOND)
    async with direct(shop, config, bot) as ctx:
        data = AdmCb(section="games", action="list", item_id=0, page=1, value="")
        screen = await SECTIONS["games"](ctx, data)
    assert screen is not None and screen.rows[0][0].text.endswith(" · 4 игр")


async def test_the_panel_says_the_same_number_of_people(
    shop: async_sessionmaker, config: Settings, bot: Bot
) -> None:
    await add(shop, ADMIN_ID, ADDED, SECOND)
    async with direct(shop, config, bot) as ctx:
        assert "👥 Пользователей: 2\n" in await menu.summary(ctx)
