"""Who is on the web version, counted without keeping who they are (for «🌐 Сайт»).

Opened the site: the sign-in page asks the server's hello (webchat/routes.py) whenever it loads.
A browser is told apart by a hash of its address and User-Agent with a random salt of the day;
the salt and the hashes live only in this process's memory and are dropped when the shop's day
changes, and the database gets one number a day (`site_opens`). So the same browser counts once a
day, the address is never written anywhere, and nothing ties one day's visitor to another's. A
restart forgets the day's hashes: a browser that comes back after it counts again that day.

Now on the site: the accounts with the page open (its websocket) or whose page asked anything in
the last NOW_SECONDS, in memory only."""

import hashlib
import ipaddress
import logging
import secrets
import time
from collections import Counter
from datetime import date, datetime, tzinfo

from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.repos.uow import Uow

logger = logging.getLogger(__name__)
MAX_VISITORS = 200_000  # hashes a day: past it a flood of made-up browsers is not counted
MAX_PER_NETWORK = 1_000  # browsers a day from one address: a carrier's is shared by many people
NOW_SECONDS = 15 * 60


def _network(address: str) -> str:
    """An IPv4 address, or the /64 of an IPv6 one, which one machine has all of."""
    try:
        ip = ipaddress.ip_address(address)
    except ValueError:
        return address
    return address if ip.version == 4 else str(ipaddress.ip_network(f"{ip}/64", strict=False))


class Visitors:
    """The browsers of the current shop day, as salted hashes."""

    def __init__(self) -> None:
        self._day: date | None = None
        self._salt = b""
        self._seen: set[bytes] = set()
        self._networks: Counter[bytes] = Counter()

    def _hash(self, text: str) -> bytes:
        return hashlib.sha256(self._salt + text.encode("utf-8", "replace")).digest()[:16]

    def first_today(self, day: date, address: str, agent: str) -> bool:
        """True the first time this browser comes on this day."""
        if day != self._day:
            self._day, self._salt, self._seen = day, secrets.token_bytes(32), set()
            self._networks.clear()
        if len(self._seen) >= MAX_VISITORS:
            return False
        key, network = self._hash(f"{address}\n{agent}"), self._hash(_network(address))
        if key in self._seen or self._networks[network] >= MAX_PER_NETWORK:
            return False
        self._networks[network] += 1
        self._seen.add(key)
        return True


class Online:
    """When each account's page last asked something (forgotten after NOW_SECONDS) and which
    accounts have a page open now (its websocket)."""

    def __init__(self) -> None:
        self._at: dict[int, float] = {}
        self._open: dict[int, int] = {}

    def seen(self, user_id: int, now: float | None = None) -> None:
        self._at[user_id] = time.monotonic() if now is None else now
        if len(self._at) > 10_000:
            self.count(now)

    def opened(self, user_id: int) -> None:
        self._open[user_id] = self._open.get(user_id, 0) + 1
        self.seen(user_id)

    def closed(self, user_id: int) -> None:
        left = self._open.get(user_id, 0) - 1
        if left > 0:
            self._open[user_id] = left
        else:
            self._open.pop(user_id, None)
        self.seen(user_id)  # the page was open until now

    def count(self, now: float | None = None) -> int:
        """The accounts with a page open now or seen in the last NOW_SECONDS."""
        edge = (time.monotonic() if now is None else now) - NOW_SECONDS
        self._at = {uid: at for uid, at in self._at.items() if at >= edge}
        return len(self._at.keys() | self._open.keys())


VISITORS = Visitors()
ONLINE = Online()


async def opened(maker: async_sessionmaker, address: str, agent: str, tz: tzinfo) -> None:
    """The site was opened: a new browser of the day adds one to the day's number. A failure (a
    locked database) is logged and never keeps the page from opening."""
    day = datetime.now(tz).date()
    if not VISITORS.first_today(day, address, agent):
        return
    try:
        async with maker() as session:
            uow = Uow(session)
            await uow.site.add_open(day.isoformat())
            await uow.commit()
    except SQLAlchemyError as error:
        logger.warning("Could not count an opening of the site: %s", error)
