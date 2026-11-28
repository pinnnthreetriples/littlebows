"""Pieces of the Discord payment tests: a fake crypto provider, a fake Discord sender and the
steps of a buyer (every press is its own session, committed, as in production)."""

from datetime import timedelta

from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.videos import VideoDiscordSource, VideoLink
from shop_bot.discord_ui.layout import parse_custom_id
from shop_bot.discord_ui.screens import Reply, modal_for, screen_for
from shop_bot.payments.provider import ProviderInvoice, Status
from shop_bot.repos.uow import Uow
from shop_bot.services import discord_video
from shop_bot.services.render import Rendered
from tests.handlers.harness import TEST_TOKEN
from tests.unit.discord_ui.archive_fakes import Recorder

BUYER = 1076926540429926470  # a Discord snowflake: shop messages go to Discord DMs
CONFIG = Settings(bot_token=TEST_TOKEN, heleket_merchant_id="merchant", heleket_api_key="key")
Action = tuple[str, str, int]


class FakeProvider:
    """Stands in for Heleket: invoices hk:fake-1, hk:fake-2, ...; `status` is what they report."""

    can_cancel = False

    def __init__(self) -> None:
        self.status: Status = "pending"
        self.created: list[tuple[str, int]] = []

    async def create_invoice(
        self, order_ref: str, amount_usd_cents: int, description: str, lifetime: timedelta
    ) -> ProviderInvoice:
        self.created.append((order_ref, amount_usd_cents))
        n = len(self.created)
        return ProviderInvoice(f"hk:fake-{n}", f"https://pay.test/fake-{n}")

    async def get_status(self, external_id: str) -> Status:
        return self.status

    async def cancel(self, external_id: str) -> None:
        raise AssertionError("an invoice that cannot be cancelled was cancelled")


class FakeSender:
    def __init__(self) -> None:
        self.sent: list[tuple[int, Rendered]] = []

    async def send_screen(self, user_id: int, screen: Rendered) -> None:
        self.sent.append((user_id, screen))


async def stock(maker: async_sessionmaker, videos: int = 3) -> None:
    """Videos of the Discord archive channel on sale and a buyer who chose the language."""
    async with maker() as session:
        uow = Uow(session)
        for n in range(videos):
            link = VideoLink(url=f"https://discord.com/channels/1/2/{n + 1}")
            uow.session.add(link)
            await uow.flush()
            uow.session.add(
                VideoDiscordSource(link_id=link.id, guild_id=1, channel_id=2, message_id=n + 1)
            )
        discord_video.set_sender(Recorder())  # the archive channel is not here
        user, _ = await uow.discord_users.touch(BUYER, "ann", "Ann", "en-US")
        user.lang = "ru"
        await uow.commit()


async def press(maker: async_sessionmaker, action: Action, config: Settings = CONFIG) -> Reply:
    async with maker() as session:
        uow = Uow(session)
        user = await uow.discord_users.get(BUYER)
        assert user is not None
        reply = await screen_for(uow, action, user, config)
        await uow.commit()
        return reply


async def submit(maker: async_sessionmaker, name: str, arg: int, values: dict[str, str]) -> Reply:
    async with maker() as session:
        uow = Uow(session)
        user = await uow.discord_users.get(BUYER)
        assert user is not None
        reply = await modal_for(uow, user, name, arg, values, CONFIG)
        await uow.commit()
        return reply


def button(screen: Reply, name: str) -> Action:
    """The action of the screen's button that runs the `name` view."""
    assert isinstance(screen, Rendered)
    for row in screen.rows:
        for spec in row:
            action = parse_custom_id(spec.callback) if spec.callback else None
            if action is not None and action[1] == name:
                return action
    raise AssertionError(f"no {name} button: {[s.callback for r in screen.rows for s in r]}")


def has_button(screen: Reply, name: str) -> bool:
    try:
        button(screen, name)
    except AssertionError:
        return False
    return True
