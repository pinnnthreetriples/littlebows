"""What the owner's reports on the games read (services/games/report.py and its neighbours)."""

from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.repos.game_report import GameReportRepo
from shop_bot.repos.room_report import RoomReportRepo
from shop_bot.repos.shop_report import ShopReportRepo


class ReportRepos:
    def __init__(self, session: AsyncSession) -> None:
        self.game = GameReportRepo(session)
        self.room = RoomReportRepo(session)
        self.shop = ShopReportRepo(session)
