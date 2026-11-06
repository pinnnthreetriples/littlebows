from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.repos.catalog import CatalogRepo
from shop_bot.repos.copier import CopierRepo
from shop_bot.repos.games import GameRepo
from shop_bot.repos.generic import GenericRepo
from shop_bot.repos.ledger import LedgerRepo
from shop_bot.repos.notices import NoticeRepo
from shop_bot.repos.orders import OrderRepo
from shop_bot.repos.payments import TopUpRepo
from shop_bot.repos.promos import PromoRepo
from shop_bot.repos.screens import ScreenRepo
from shop_bot.repos.settings import SettingsRepo
from shop_bot.repos.stars_payments import StarsPaymentRepo
from shop_bot.repos.stats import StatsRepo
from shop_bot.repos.users import UserRepo
from shop_bot.repos.videos import VideoRepo


class Uow:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session
        self.screens = ScreenRepo(session)
        self.catalog = CatalogRepo(session)
        self.users = UserRepo(session)
        self.ledger = LedgerRepo(session)
        self.orders = OrderRepo(session)
        self.promos = PromoRepo(session)
        self.topups = TopUpRepo(session)
        self.stars_payments = StarsPaymentRepo(session)
        self.settings = SettingsRepo(session)
        self.generic = GenericRepo(session)
        self.stats = StatsRepo(session)
        self.copier = CopierRepo(session)
        self.notices = NoticeRepo(session)
        self.games = GameRepo(session)
        self.videos = VideoRepo(session)

    def add(self, obj: object) -> None:
        self.session.add(obj)

    async def delete(self, obj: object) -> None:
        await self.session.delete(obj)

    async def refresh(self, obj: object) -> None:
        await self.session.refresh(obj)

    async def flush(self) -> None:
        await self.session.flush()

    async def commit(self) -> None:
        await self.session.commit()

    async def rollback(self) -> None:
        await self.session.rollback()
