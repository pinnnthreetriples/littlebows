"""Rows for the drill-down tests of «📊 Статистика» and «🚚 Доставка видео»: small builders that
make the data the way the bot does (an order with its video issues, an invoice, a play)."""

from datetime import UTC, datetime, timedelta
from itertools import count

from aiogram.types import InlineKeyboardMarkup
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.games import GamePlay
from shop_bot.db.models.invoices import Invoice
from shop_bot.db.models.shop import Order, User
from shop_bot.db.models.video_delivery import VideoDelivery
from shop_bot.db.models.videos import VideoIssue, VideoLink
from shop_bot.db.models.visits import DayVisit
from shop_bot.handlers.admin.stats import midnight
from shop_bot.repos.uow import Uow
from shop_bot.services.funnel import local_day
from shop_bot.services.seed_data import DAY_VISITS_SINCE
from tests.handlers.harness import TEST_TOKEN, Chatter

_ids = count(1)
DAY = timedelta(days=1)
TZ = Settings(bot_token=TEST_TOKEN).tz  # the shop time of the tests' config


def ago(**delta: float) -> datetime:
    """A moment as the database keeps it: naive UTC. Less than a day back is «earlier today» in
    the tests, so it is squeezed into the part of the shop's day that has passed: right after
    midnight `ago(minutes=5)` is still today, and it stays before `ago(minutes=4)`."""
    now = datetime.now(UTC)
    back = timedelta(**delta)
    if back < DAY:
        back = (now.replace(tzinfo=None) - midnight(now.astimezone(TZ).date(), TZ)) * (back / DAY)
    return now.replace(tzinfo=None) - back


def add_user(
    session: AsyncSession, uid: int, username: str | None = None, name: str = "", **fields: object
) -> User:
    user = User(id=uid, username=username, first_name=name, **fields)
    session.add(user)
    return user


async def add_links(session: AsyncSession, how_many: int) -> list[VideoLink]:
    links = [VideoLink(url=f"https://mega.nz/file/v{next(_ids)}#key") for _ in range(how_many)]
    session.add_all(links)
    await session.flush()
    return links


async def add_order(
    session: AsyncSession,
    uid: int,
    source: str,
    links: list[VideoLink],
    at: datetime,
    *,
    delivery: str | list[str] | None = None,
    title: str = "🎬 Видео",
) -> Order:
    """An order with its video issues; `delivery` adds one delivery row per link, all in one
    state or each in its own (a list)."""
    states = [delivery] * len(links) if isinstance(delivery, str) else delivery
    order = Order(
        user_id=uid,
        product_name=title,
        price_cents=0,
        total_cents=0,
        status="delivered",
        content="\n".join(link.url for link in links),
        source=source,
        created_at=at,
    )
    session.add(order)
    await session.flush()
    for position, link in enumerate(links):
        session.add(VideoIssue(user_id=uid, link_id=link.id, order_id=order.id, created_at=at))
        if states:
            session.add(
                VideoDelivery(
                    order_id=order.id,
                    position=position,
                    url=link.url,
                    link_id=link.id,
                    status=states[position],
                    created_at=at,
                    started_at=at,
                )
            )
    await session.flush()
    return order


async def add_invoice(
    session: AsyncSession,
    uid: int,
    at: datetime,
    *,
    kind: str = "video",
    method: str = "stars",
    stars: int = 0,
    cents: int = 0,
    status: str = "delivered",
    order: Order | None = None,
    item: int = 1,
    **fields: object,
) -> Invoice:
    invoice = Invoice(
        user_id=uid,
        kind=kind,
        item=item,
        method=method,
        status=status,
        stars=stars,
        cents=cents,
        created_at=at,
        paid_at=at,
        order_id=order.id if order else None,
        **fields,
    )
    session.add(invoice)
    await session.flush()
    return invoice


async def add_play(
    session: AsyncSession,
    uid: int,
    at: datetime,
    *,
    game_id: int = 1,
    free: bool = True,
    videos: int = 0,
    tries: int = 0,
    order: Order | None = None,
    prize_id: int | None = None,
    title: str | None = None,  # the prize's own name as the play recorded it
) -> GamePlay:
    n = next(_ids)
    play = GamePlay(
        user_id=uid,
        game_id=game_id,
        prize_id=prize_id,
        prize_title=title,
        videos_count=videos,
        tries_count=tries,
        order_id=order.id if order else None,
        free=free,
        day=f"day{n}" if free else None,
        request_id=f"req{n}",
        created_at=at,
    )
    session.add(play)
    await session.flush()
    return play


def add_visit(session: AsyncSession, uid: int, at: datetime, place: str = "bot") -> None:
    session.add(DayVisit(user_id=uid, day=local_day(at, TZ).isoformat(), place=place, first_at=at))


async def visits_known_since(maker: async_sessionmaker, since: datetime) -> str:
    """The visits began to be recorded at `since`; returns its day as the screens write it."""
    async with maker() as session:
        uow = Uow(session)
        await uow.settings.set(DAY_VISITS_SINCE, since.isoformat())
        await uow.commit()
    return local_day(since, TZ).strftime("%d.%m.%Y")


async def enforce_foreign_keys(maker: async_sessionmaker) -> None:
    """The test database does not enforce foreign keys (the production one does): this turns
    them on, so deleting an order or a video does what `ON DELETE` says in production."""
    async with maker() as session:
        await session.execute(text("PRAGMA foreign_keys=ON"))


def callbacks(chat: Chatter) -> list[str]:
    markup = chat.last.reply_markup if chat.last else None
    assert isinstance(markup, InlineKeyboardMarkup)
    return [b.callback_data for row in markup.inline_keyboard for b in row if b.callback_data]


def assert_short(chat: Chatter) -> None:
    """Telegram refuses a button whose callback data is over 64 bytes, and a text over 4096."""
    assert all(len(data.encode()) <= 64 for data in callbacks(chat))
    assert len(chat.text()) <= 4096


def count_on(chat: Chatter, label: str) -> int:
    """The number a button carries: «🎬 Видео 12» gives 12."""
    text = next(b for b in chat.buttons() if label in b)
    return int(text.rsplit(" ", 1)[1])


def line_count(chat: Chatter) -> int:
    """The numbered lines of a list screen."""
    return sum(1 for line in chat.text().splitlines() if line.partition(". ")[0].isdigit())


def ticked(chat: Chatter, label: str) -> bool:
    """The button that starts with `label` is the chosen one (it carries «✅»)."""
    return any(b.startswith(f"✅ {label}") for b in chat.buttons())
