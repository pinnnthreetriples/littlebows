"""Everything of «Барабаны» in the database behind one name of the unit of work (`uow.reels`)."""

from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.repos.reel_prizes import ReelPrizeRepo
from shop_bot.repos.reel_stats import ReelStatsRepo
from shop_bot.repos.reels import ReelRepo


class Reels:
    def __init__(self, session: AsyncSession) -> None:
        self.prizes = ReelPrizeRepo(session)
        self.spins = ReelRepo(session)
        self.stats = ReelStatsRepo(session)
