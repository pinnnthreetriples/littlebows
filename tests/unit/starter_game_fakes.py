import asyncio
from datetime import UTC, datetime

from shop_bot.repos.uow import Uow
from shop_bot.services.games.play import play
from tests.limits_off import limits_off
from tests.sapper_on import sapper_on
from tests.unit.starter_fakes import BUYER, STARTER
from tests.unit.test_games_roll import seeded

NOW = datetime(2026, 11, 11, 12)


def expected(count):
    return (STARTER + [f"https://t.me/c/5555555555/{n}" for n in range(7, count + 1)])[:count]


async def game(maker, count=1, kind="wheel", user_id=BUYER, tries=20):
    async with maker() as session:
        uow = Uow(session)
        await uow.users.touch(user_id, None, "Player", None)
        user = await uow.users.get(user_id)
        user.game_tries = tries
        await limits_off(uow)
        await sapper_on(uow)
        game = await uow.games.game_by_kind(kind)
        game.enabled = True
        tier = await uow.games.main_tier()
        for old in await uow.games.prizes(tier.id):
            await uow.games.delete_prize(old.id)
        prize = await uow.games.add_prize(tier.id, count, 1)
        await uow.commit()
        return game.id, tier.id, prize.id


async def award(maker, game_id, request_id, user_id=BUYER):
    async with maker() as session:
        uow = Uow(session)
        result = await play(uow, user_id, game_id, request_id, NOW, seeded(1), tz=UTC)
        order = await uow.orders.get(result.order_id) if result.order_id else None
        return result, order.content.splitlines() if order else []


def reset_locks(monkeypatch):
    from shop_bot.services import user_admin, videos
    from shop_bot.services.games import play as games

    lock = asyncio.Lock()
    for module in (user_admin, videos, games):
        monkeypatch.setattr(module, "buy_lock", lock)
