from collections.abc import Callable

from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot import analytics
from shop_bot.db.models.room import StarMove
from shop_bot.repos.admin_actions import AdminActionRepo
from shop_bot.repos.admin_alerts import AdminAlertRepo
from shop_bot.repos.admins import AdminRepo
from shop_bot.repos.antifraud import AntifraudRepo
from shop_bot.repos.chests import ChestRepo
from shop_bot.repos.day_visits import DayVisitRepo
from shop_bot.repos.deck import DeckRepo
from shop_bot.repos.discounts import DiscountRepo
from shop_bot.repos.economy import EconomyRepo
from shop_bot.repos.finance import FinanceRepo
from shop_bot.repos.funnel import FunnelRepo
from shop_bot.repos.game_limits import GameLimitsRepo
from shop_bot.repos.game_streak import GameStreakRepo
from shop_bot.repos.games import GameRepo
from shop_bot.repos.gifts import GiftRepo
from shop_bot.repos.invoices import InvoiceRepo
from shop_bot.repos.linked import LinkedRepo
from shop_bot.repos.newbie_pings import NewbiePingRepo
from shop_bot.repos.notices import NoticeRepo
from shop_bot.repos.one_off import OneOffRepo
from shop_bot.repos.order_card import OrderCardRepo
from shop_bot.repos.order_lists import OrderListRepo
from shop_bot.repos.orders import OrderRepo
from shop_bot.repos.payout_lists import PayoutListRepo
from shop_bot.repos.play_draws import PlayDrawRepo
from shop_bot.repos.premium import PremiumRepo
from shop_bot.repos.promos import PromoRepo
from shop_bot.repos.reels_all import Reels
from shop_bot.repos.repeat import RepeatRepo
from shop_bot.repos.sale import SaleRepo
from shop_bot.repos.scenarios import ScenarioRepo
from shop_bot.repos.screens import ScreenRepo
from shop_bot.repos.settings import SettingsRepo
from shop_bot.repos.site_funnel import SiteFunnelRepo
from shop_bot.repos.staff import StaffRepo
from shop_bot.repos.staff_ledger import StaffLedgerRepo
from shop_bot.repos.staff_reports import StaffReportsRepo
from shop_bot.repos.stars_payments import StarsPaymentRepo
from shop_bot.repos.stats import StatsRepo
from shop_bot.repos.stats_daily import DailyRepo
from shop_bot.repos.stats_lists import StatsListRepo
from shop_bot.repos.tariffs import TariffRepo
from shop_bot.repos.users import UserRepo
from shop_bot.repos.video_channels import VideoChannelsRepo
from shop_bot.repos.video_delivery import VideoDeliveryRepo
from shop_bot.repos.video_peek import VideoPeekRepo
from shop_bot.repos.video_starter import VideoStarterRepo
from shop_bot.repos.videos import VideoRepo
from shop_bot.repos.visits import VisitsRepo
from shop_bot.repos.wallet import WalletRepo
from shop_bot.repos.web_chat import WebChatRepo


class Uow:
    # The admin whose press this is (services/admin_journal.watch); None: a player or the job.
    actor: int | None = None

    def __init__(self, session: AsyncSession) -> None:
        self.session = session
        self.screens = ScreenRepo(session)
        self.admin_actions = AdminActionRepo(session)
        self.admin_alerts = AdminAlertRepo(session)
        self.admins = AdminRepo(session)
        self.antifraud = AntifraudRepo(session)
        self.linked = LinkedRepo(session)
        self.users = UserRepo(session)
        self.orders = OrderRepo(session)
        self.promos = PromoRepo(session)
        self.discounts = DiscountRepo(session)
        self.economy = EconomyRepo(session)
        self.invoices = InvoiceRepo(session)
        self.stars_payments = StarsPaymentRepo(session)
        self.settings = SettingsRepo(session)
        self.stats = StatsRepo(session)
        self.stat_lists = StatsListRepo(session)
        self.daily = DailyRepo(session)
        self.funnel = FunnelRepo(session)
        self.order_lists = OrderListRepo(session)
        self.order_cards = OrderCardRepo(session)
        self.notices = NoticeRepo(session)
        self.newbie_pings = NewbiePingRepo(session)
        self.repeat = RepeatRepo(session)
        self.one_off = OneOffRepo(session)
        self.games = GameRepo(session)
        self.reels = Reels(session)
        self.play_draws = PlayDrawRepo(session)
        self.game_limits = GameLimitsRepo(session)
        self.deck = DeckRepo(session)
        self.chests = ChestRepo(session)
        self.sale = SaleRepo(session)
        self.payout_lists = PayoutListRepo(session)
        self.wallet = WalletRepo(session, on_move=self._star_moved)
        self.gifts = GiftRepo(session)
        self.game_streak = GameStreakRepo(session)
        self.scenarios = ScenarioRepo(session)
        self.videos = VideoRepo(session)
        self.video_starter = VideoStarterRepo(session)
        self.video_channels = VideoChannelsRepo(session)
        self.deliveries = VideoDeliveryRepo(session)
        self.peeks = VideoPeekRepo(session)
        self.tariffs = TariffRepo(session)
        self.premium = PremiumRepo(session)
        self.visits = VisitsRepo(session)
        self.day_visits = DayVisitRepo(session)
        self.web_chat = WebChatRepo(session)
        self.site = SiteFunnelRepo(session)
        self._after_commit: list[Callable[[], None]] = []

    @property
    def finance(self) -> FinanceRepo:
        return FinanceRepo(self.session)

    @property
    def staff(self) -> StaffRepo:
        return StaffRepo(self.session)

    @property
    def staff_ledger(self) -> StaffLedgerRepo:
        return StaffLedgerRepo(self.session)

    @property
    def staff_reports(self) -> StaffReportsRepo:
        return StaffReportsRepo(self.session)

    def after_commit(self, action: Callable[[], None]) -> None:
        """Runs `action` once what this unit of work wrote is committed and visible to others."""
        self._after_commit.append(action)

    def _star_moved(self, move: StarMove) -> None:
        """A change of a player's game stars, by its kind (db/models/room.py StarMove), once it is
        committed (every one but the spins of «Барабаны»): what the economy really gives and takes,
        to compare with its model."""
        props = {"kind": move.kind, "amount": move.amount}
        analytics.on_commit(self, move.user_id, "stars_move", props)

    def add(self, obj: object) -> None:
        self.session.add(obj)

    async def delete(self, obj: object) -> None:
        await self.session.delete(obj)

    async def refresh(self, obj: object) -> None:
        await self.session.refresh(obj)

    async def flush(self) -> None:
        await self.session.flush()

    async def save(self) -> None:
        """Commits, and leaves the `after_commit` actions to the next `commit`: for what must not
        wait for Telegram's answer while the background work should still start after it."""
        await self.session.commit()

    async def commit(self) -> None:
        await self.session.commit()
        actions, self._after_commit = self._after_commit, []
        for action in actions:
            action()

    async def rollback(self) -> None:
        await self.session.rollback()
        self._after_commit.clear()
