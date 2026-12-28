"""Shared pieces of the tests of tries bought from the account (services/games/tries_for_stars.py)."""

from collections.abc import Awaitable, Callable
from datetime import timedelta
from itertools import count as numbers

from aiohttp.test_utils import TestClient
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.games import GamePlay
from shop_bot.db.models.invoices import Invoice
from shop_bot.db.models.shop import StarsPayment
from shop_bot.repos.uow import Uow
from shop_bot.services.games import spend
from shop_bot.services.lifetime import utc_now
from tests.webapp.conftest import PLAYER, auth
from tests.webapp.deck_helpers import user_row

Buy = Callable[..., Awaitable[tuple[int, dict]]]
DONE = (200, {"url": "", "method": "wallet"})
_asked = numbers()


def buyer(web: TestClient) -> Buy:
    """Presses «Купить» on the page. Every press is a request of its own unless `request_id` repeats one."""

    async def send(
        count: object, price: object, request_id: object = None, user: int = PLAYER
    ) -> tuple[int, dict]:
        name = f"buy-req-{next(_asked):06}" if request_id is None else request_id
        body = {"count": count, "price": price, "method": "wallet", "request_id": name}
        resp = await web.post("/api/tries/buy", headers=auth(user), json=body)
        return resp.status, await resp.json()

    return send


async def accounts(maker: async_sessionmaker, user_id: int = PLAYER) -> tuple[int, int, int, int]:
    """(bought tries, won tries, stars to play with, stars to take out)"""
    row = await user_row(maker, user_id)
    to_play = row.game_stars - row.game_stars_out
    return row.game_tries, row.bonus_tries, to_play, row.game_stars_out


async def counted(maker: async_sessionmaker) -> tuple[int, int, int]:
    """What the withdrawal and the home's gifts count: (paid with money, played for it, spent)."""
    async with maker() as session:
        uow = Uow(session)
        act = await uow.antifraud.activity(PLAYER)
        return act.deposited_stars, act.wagered_stars, await uow.gifts.spent(PLAYER)


async def money_pack(
    maker: async_sessionmaker, tries: int, stars: int, *, off: int = 0, charge: str = "ch-1"
) -> int:
    """A pack paid in Telegram Stars a moment ago, its tries given; the invoice."""
    async with maker() as session:
        uow = Uow(session)
        invoice = Invoice(
            user_id=PLAYER,
            kind="game_tries",
            item=tries,
            method="stars",
            status="delivered",
            cents=0,
            stars=stars,
            discount_pct=off,
            stars_charge_id=charge,
            paid_at=utc_now(),
        )
        uow.add(invoice)
        await uow.flush()
        paid = {"charge_id": charge, "payload": f"inv-{invoice.id}", "currency": "XTR"}
        uow.add(StarsPayment(**paid, total_amount=stars, status="credited", invoice_id=invoice.id))
        await uow.users.add_tries(PLAYER, tries, bonus=False, kind="buy", ref=invoice.id)
        await uow.commit()
        return invoice.id


async def played(maker: async_sessionmaker, plays: int, *, minutes_ago: int = 0) -> None:
    """The player spends `plays` bought tries on the wheel and wins nothing."""
    async with maker() as session:
        uow = Uow(session)
        game = await uow.games.game_by_kind("wheel")
        assert game is not None
        for _ in range(plays):
            move = await spend.take(uow, PLAYER, "bought", 0)
            assert move is not None
            row = GamePlay(
                user_id=PLAYER,
                game_id=game.id,
                free=False,
                source="bought",
                request_id=f"played-{next(_asked):06}",
                created_at=utc_now() - timedelta(minutes=minutes_ago),
            )
            uow.add(row)
            await uow.flush()
            move.ref = row.id
        await uow.commit()
