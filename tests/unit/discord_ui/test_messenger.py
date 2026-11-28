"""The shop's own messages reach both messengers: the router, the Discord DMs, the services."""

from collections.abc import Iterator
from types import SimpleNamespace
from typing import Any

import discord
import pytest
from aiogram.exceptions import TelegramBadRequest
from aiogram.methods import SendDocument
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.shop import Order
from shop_bot.discord_ui import messenger as dm
from shop_bot.repos.uow import Uow
from shop_bot.services import discord_video, fulfil, messenger
from shop_bot.services.games import deliver
from shop_bot.services.messenger import RetryLater, SendFailed, Unreachable
from shop_bot.services.notify import to_client
from shop_bot.services.render import Rendered
from tests.unit.discord_ui.archive_fakes import Recorder, discord_stock
from tests.unit.stars_fakes import CONFIG, invoice, recording_bot, row, sent

DC = 1076926540429926470
TG = 77


def _error(cls: type[discord.HTTPException], status: int, retry: str | None = None) -> Exception:
    headers = {"Retry-After": retry} if retry else {}
    response: Any = SimpleNamespace(status=status, reason="x", headers=headers)
    return cls(response, {"code": 50007, "message": "Cannot send messages to this user"})


class FakeChannel:
    def __init__(self, failures: list[Exception]) -> None:
        self.id = 555
        self.failures = failures
        self.sent: list[str] = []

    async def send(self, content: str, view: object = None) -> None:
        if self.failures:
            raise self.failures.pop(0)
        self.sent.append(content)


class FakeUser:
    def __init__(self, client: "FakeClient") -> None:
        self.client = client

    async def create_dm(self) -> FakeChannel:
        self.client.created += 1
        return self.client.channel


class FakeClient:
    def __init__(self, failures: list[Exception] | None = None) -> None:
        self.channel = FakeChannel(failures or [])
        self.fetched = 0
        self.created = 0

    async def fetch_user(self, user_id: int) -> FakeUser:
        self.fetched += 1
        return FakeUser(self)


@pytest.fixture(autouse=True)
def no_discord() -> Iterator[None]:
    yield
    messenger.set_discord(None)


def _install(maker: async_sessionmaker, failures: list[Exception] | None = None) -> FakeClient:
    client = FakeClient(failures)
    dm.install(client, maker)  # type: ignore[arg-type]  # a fake client
    return client


async def test_telegram_ids_go_through_the_bot_and_discord_ids_do_not(
    sessionmaker: async_sessionmaker,
) -> None:
    client = _install(sessionmaker)
    bot = recording_bot()
    await messenger.send_screen(bot, TG, Rendered(text="hi"))
    assert sent(bot, TG) == ["hi"] and client.channel.sent == []
    await messenger.send_screen(bot, DC, Rendered(text="yo"))
    assert client.channel.sent == ["yo"] and sent(bot, DC) == []


async def test_without_a_discord_client_the_send_fails_for_later() -> None:
    with pytest.raises(SendFailed):
        await messenger.send_screen(recording_bot(), DC, Rendered(text="x"))
    assert await messenger.send_text(recording_bot(), DC, "x") is False


async def test_the_dm_is_opened_once_and_remembered(sessionmaker: async_sessionmaker) -> None:
    async with sessionmaker() as session:
        await Uow(session).discord_users.touch(DC, "ann", "Ann", None)
        await session.commit()
    client = _install(sessionmaker)
    for text in ("a", "b"):
        assert await messenger.send_text(recording_bot(), DC, text)
    assert (client.fetched, client.created, client.channel.sent) == (1, 1, ["a", "b"])
    async with sessionmaker() as session:
        profile = await Uow(session).discord_users.get(DC)
    assert profile is not None and profile.dm_channel_id == 555


async def test_closed_dms_make_the_user_unreachable(sessionmaker: async_sessionmaker) -> None:
    _install(sessionmaker, [_error(discord.Forbidden, 403)])
    with pytest.raises(Unreachable):
        await messenger.send_screen(recording_bot(), DC, Rendered(text="x"))
    _install(sessionmaker, [_error(discord.Forbidden, 403)])
    assert await messenger.send_text(recording_bot(), DC, "x") is False


async def test_a_rate_limit_is_waited_out_once(
    sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    waits: list[float] = []

    async def sleep(seconds: float) -> None:
        waits.append(seconds)

    monkeypatch.setattr(dm.asyncio, "sleep", sleep)
    client = _install(sessionmaker, [_error(discord.HTTPException, 429, "2.5")])
    await messenger.send_screen(recording_bot(), DC, Rendered(text="x"))
    assert waits == [2.5] and client.channel.sent == ["x"]
    _install(sessionmaker, [_error(discord.HTTPException, 429), _error(discord.HTTPException, 429)])
    with pytest.raises(RetryLater):
        await messenger.send_screen(recording_bot(), DC, Rendered(text="x"))


async def test_another_discord_failure_is_a_passing_one(sessionmaker: async_sessionmaker) -> None:
    _install(sessionmaker, [_error(discord.HTTPException, 500)])
    with pytest.raises(SendFailed):
        await messenger.send_screen(recording_bot(), DC, Rendered(text="x"))


async def test_to_client_reaches_a_discord_user(sessionmaker: async_sessionmaker) -> None:
    client = _install(sessionmaker)
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.discord_users.touch(DC, "ann", "Ann", None)
        assert await to_client(recording_bot(), uow, DC, "Привет {x}", x=1)
    assert client.channel.sent == ["Привет 1"]
    _install(sessionmaker, [_error(discord.Forbidden, 403)])
    async with sessionmaker() as session:
        assert not await to_client(recording_bot(), Uow(session), DC, "Привет")


async def test_a_purchase_is_announced_to_a_discord_buyer(
    sessionmaker: async_sessionmaker,
) -> None:
    await discord_stock(sessionmaker)
    client = _install(sessionmaker)
    discord_video.set_sender(Recorder())  # install() put the real one: the archive is not here
    invoice_id = await invoice(sessionmaker, user_id=DC, status="paid", count=1)
    bot = recording_bot()
    async with sessionmaker() as session:
        assert await fulfil.complete(Uow(session), bot, CONFIG, invoice_id)
    assert (await row(sessionmaker, invoice_id)).notified_at is not None
    assert len(client.channel.sent) == 1 and sent(bot, DC) == []


async def test_a_discord_buyer_with_closed_dms_is_not_retried(
    sessionmaker: async_sessionmaker,
) -> None:
    await discord_stock(sessionmaker)
    _install(sessionmaker, [_error(discord.Forbidden, 403)])
    discord_video.set_sender(Recorder())
    invoice_id = await invoice(sessionmaker, user_id=DC, status="paid", count=1)
    async with sessionmaker() as session:
        assert await fulfil.complete(Uow(session), recording_bot(), CONFIG, invoice_id)
    assert (await row(sessionmaker, invoice_id)).notified_at is not None


async def test_a_telegram_error_while_building_the_prize_screen_is_only_logged(
    sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    async def broken(*_args: object, **_kwargs: object) -> Rendered:
        raise TelegramBadRequest(method=SendDocument(chat_id=1, document="x"), message="bad")

    monkeypatch.setattr(deliver, "order_screen", broken)
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.users.touch(TG, None, "Buyer", None)
        order = Order(
            user_id=TG,
            product_name="Video",
            price_cents=100,
            total_cents=100,
            status="delivered",
            content="x",
            source="video",
        )
        uow.add(order)
        await uow.commit()
        order_id = order.id
    await deliver.send_prize(recording_bot(), sessionmaker, order_id)  # must not raise
