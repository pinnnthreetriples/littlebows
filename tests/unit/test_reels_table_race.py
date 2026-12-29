"""Two saves of the whole table of «Барабаны» at once (services/games/reels/table.py)."""

import asyncio

from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.reels import ReelPrize
from shop_bot.repos.uow import Uow
from shop_bot.services.errors import Notice
from shop_bot.services.games.reels import editor, table, terms
from shop_bot.services.games.reels.economics import FREE
from shop_bot.services.games.reels.terms import SWITCH
from shop_bot.services.seed_reels import PRIZES
from tests.reels_setup import no_prizes
from tests.unit.test_reels_seed import PROD_PRICE, PROD_SECTORS
from tests.unit.test_reels_table import _id, _seen, _weights, _wins


async def _page(
    both: asyncio.Barrier, maker: async_sessionmaker, kind: str, amount: int, free: int
) -> str | None:
    """One owner's page: it read the table, then saves its change of it."""
    async with maker() as session:
        uow = Uow(session)
        wins, seen = await _wins(uow), await _seen(uow, {})
        key = await _id(uow, kind, amount)
        await both.wait()  # neither saves before the other has read the page
        try:
            await table.save_table(uow, wins | {key: (free, wins[key][1])}, {}, seen)
        except Notice as refused:
            return str(refused)
        await uow.commit()
        return None


async def test_two_saves_at_once_cannot_pass_together(filedb: async_sessionmaker) -> None:
    """Each is within the limit by itself; the second meets the chances the first has written, which
    are not those it was drawn from."""
    async with filedb() as session:
        uow = Uow(session)
        await no_prizes(uow)
        for kind, amount, symbol, length, rows, weight, paid in PRIZES:
            uow.add(
                ReelPrize(
                    kind=kind,
                    amount=amount,
                    symbol=symbol,
                    length=length,
                    rows=rows,
                    weight=weight,
                    paid_weight=paid,
                )
            )
        await uow.wallet.set_sectors(PROD_SECTORS)
        await uow.settings.set(terms.PRICE, str(PROD_PRICE))
        await uow.settings.set(SWITCH, "1")
        await uow.commit()
    both = asyncio.Barrier(2)
    said = await asyncio.gather(
        _page(both, filedb, "stars", 50, 600), _page(both, filedb, "stars", 100, 300)
    )
    async with filedb() as session:
        uow = Uow(session)
        look = await editor.outlook(uow, await uow.reels.prizes.all())
        assert (look.most[FREE] or 1) <= 0.25
        for n in (0, 1):
            assert sum(pair[n] for pair in (await _weights(uow)).values()) == table.UNITS
    assert said.count(None) == 1 and table.OTHER_CHANCES in said
