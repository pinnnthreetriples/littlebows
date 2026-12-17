"""Who is asking the web chat's API, and how often a code may be tried."""

import ipaddress
import time
from collections import OrderedDict, deque
from collections.abc import Awaitable, Callable

from aiogram.types import User
from aiohttp import web
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.repos.uow import Uow
from shop_bot.services import admins, site_visits
from shop_bot.services.i18n import guess, t, using
from shop_bot.services.identity import is_web_guest
from shop_bot.services.web_access import SESSION, BadToken, Claims, current, verify
from shop_bot.webapp.keys import CONFIG, MAKER
from shop_bot.webchat.updates import person

SCHEME = "wcs "
WINDOW = 600  # seconds
PER_ADDRESS = 10  # tries of a code from one address per window
PER_NETWORK = 30  # tries from one /24 (IPv4) or /64 (IPv6) per window
OVERALL = 300  # tries from everyone per window: the last resort against a guesser of many networks
GUESTS_PER_ADDRESS = 20  # new guests from one address per window (a carrier's shared address)
GUESTS_PER_NETWORK = 40  # the same from one /24 or /64: a carrier's pool has a few shared ones
GUESTS_OVERALL = 600  # new guests from everyone per window
EMOJI_PER_ADDRESS = 300  # emoji pictures not yet kept, asked from one address per window
EMOJI_OVERALL = 3000  # the same from everyone per window: each may be a call to Telegram
ACTIONS_PER_USER = 300  # messages and button presses of one user per window
# The same of a network's guests together: guests are free to make, Telegram accounts are not.
# There is no limit of everyone: a crowd of guests would lock the shop's buyers out with it.
ACTIONS_PER_NETWORK = 3000
MAX_KEYS = 20_000  # addresses, networks and users remembered at once: the quietest go first
WHO = web.RequestKey("web_person", User)


class Attempts:
    """Tries over the last WINDOW seconds: per address, per network and from everyone (`overall`
    0: no such limit).

    A sign-in counts a try for its address before the robot check (`mine`) and for its network
    and everyone only once the check passed (`shared`): whoever fails the check uses up nothing
    but their own address's tries, so many addresses without a solved check lock nobody out.

    The keys are kept in the order of their last try: the quiet ones are first, and are dropped
    from there as their window ends, so a try costs the same however many addresses came."""

    def __init__(
        self, per_address: int = PER_ADDRESS, overall: int = OVERALL, per_network: int = 0
    ) -> None:
        self._seen: OrderedDict[str, deque[float]] = OrderedDict()
        self._all: deque[float] = deque()
        self._per_address, self._overall, self._per_network = per_address, overall, per_network

    def _forget(self, moment: float) -> None:
        """Drops the keys whose last try is a window old: the first ones in the order."""
        while self._seen:
            tries = self._seen[next(iter(self._seen))]
            if tries and tries[-1] >= moment - WINDOW:
                return
            self._seen.popitem(last=False)

    def _recent(self, key: str | None, moment: float) -> deque[float]:
        found = self._all if key is None else self._seen.get(key, deque())
        while found and found[0] < moment - WINDOW:
            found.popleft()
        return found

    def _take(self, limits: list[tuple[str | None, int]], now: float | None) -> bool:
        """One more try under every limit, or none at all when one of them is reached."""
        moment = time.monotonic() if now is None else now
        self._forget(moment)
        found = [(key, self._recent(key, moment), limit) for key, limit in limits if limit]
        if any(len(tries) >= limit for _, tries, limit in found):
            return False
        for key, tries, _ in found:
            tries.append(moment)
            if key is not None:
                self._seen[key] = tries
                self._seen.move_to_end(key)
        while len(self._seen) > MAX_KEYS:
            self._seen.popitem(last=False)
        return True

    def allow(self, address: str, now: float | None = None) -> bool:
        """A try of `address` that counts for everyone too."""
        return self._take([(visitor(address), self._per_address), (None, self._overall)], now)

    def mine(self, address: str, now: float | None = None) -> bool:
        """Any try, before the robot check: it counts for its own address only."""
        return self._take([(visitor(address), self._per_address)], now)

    def shared(self, address: str, now: float | None = None) -> bool:
        """A try that passed the robot check: it counts for its network and for everyone."""
        limits: list[tuple[str | None, int]] = [(None, self._overall)]
        if self._per_network:
            limits.append((f"net {network(address)}", self._per_network))
        return self._take(limits, now)

    def act(self, user_id: int, address: str, *, guest: bool, now: float | None = None) -> bool:
        """A message or a press of a user. A guest's counts for its network too; a Telegram
        user's only for the user, so no number of guests holds a signed-in user back."""
        limits: list[tuple[str | None, int]] = [(f"user {user_id}", self._per_address)]
        if guest and self._per_network:
            limits.append((f"net {network(address)}", self._per_network))
        return self._take(limits, now)


def _ip(address: str) -> ipaddress.IPv4Address | ipaddress.IPv6Address | None:
    try:
        ip = ipaddress.ip_address(address)
    except ValueError:
        return None
    if isinstance(ip, ipaddress.IPv6Address) and ip.ipv4_mapped is not None:
        return ip.ipv4_mapped
    return ip


def network(address: str) -> str:
    """The /24 of an IPv4 address, the /64 of an IPv6 one: what one guesser easily has all of."""
    ip = _ip(address)
    if ip is None:
        return address
    prefix = 24 if ip.version == 4 else 64
    return str(ipaddress.ip_network(f"{ip}/{prefix}", strict=False))


def visitor(address: str) -> str:
    """One visitor's key: an IPv4 address, or the /64 of an IPv6 one, which one machine has."""
    ip = _ip(address)
    if ip is None:
        return address
    return str(ip) if ip.version == 4 else network(address)


class UsedLinks:
    """The one-time links already opened, until they would have expired anyway."""

    def __init__(self) -> None:
        self._seen: dict[str, int] = {}

    def take(self, claims: Claims) -> bool:
        now = time.time()
        self._seen = {nonce: until for nonce, until in self._seen.items() if until >= now}
        if claims.nonce in self._seen:
            return False
        self._seen[claims.nonce] = claims.expires
        return True


def address(request: web.Request) -> str:
    """The visitor's address. Cloudflare's tunnel (cloudflared, on this machine) tells it in a
    header, the socket being the tunnel's; from anywhere else the header is the visitor's own
    word, and the socket's address is the visitor's."""
    peer = request.remote or "?"
    try:
        local = ipaddress.ip_address(peer).is_loopback
    except ValueError:
        local = False
    return (request.headers.get("CF-Connecting-IP") or peer) if local else peer


def refusal(status: int, error: str, message: str = "", **extra: str) -> web.Response:
    return web.json_response({"error": error, "message": message, **extra}, status=status)


async def _moved(uow: Uow, bot_token: str, token: str) -> web.Response | None:
    """A guest's session after the guest went to Telegram: the page says where the account went
    (api.js). It never gets a session of that account: the link may have been opened by anyone."""
    try:
        claims = verify(bot_token, SESSION, token)
    except BadToken:
        return None
    guest = await uow.web_chat.guest(claims.user_id) if is_web_guest(claims.user_id) else None
    if guest is None or guest.merged_into is None:
        return None
    return refusal(401, "moved")


async def identify(maker: async_sessionmaker, bot_token: str, token: str) -> User | web.Response:
    """The user of a session, or the answer that refuses it."""
    async with maker() as session:
        uow = Uow(session)
        try:
            claims = await current(uow, bot_token, SESSION, token)
        except BadToken:
            return await _moved(uow, bot_token, token) or refusal(401, "session")
        record = await uow.users.get(claims.user_id)
        if record is None:
            return refusal(401, "session")
        if record.banned:
            with using(record.lang or guess(None)):
                return refusal(403, "blocked", t(admins.BLOCKED))
        return person(record.id, record.first_name, record.username, record.lang)


Handler = Callable[[web.Request], Awaitable[web.StreamResponse]]


def signed_in(handler: Handler) -> Handler:
    """Lets the handler run only for a valid session; `request[WHO]` is its user."""

    async def guarded(request: web.Request) -> web.StreamResponse:
        header = request.headers.get("Authorization", "")
        token = header[len(SCHEME) :] if header.startswith(SCHEME) else ""
        bot_token = request.app[CONFIG].bot_token.get_secret_value()
        who = await identify(request.app[MAKER], bot_token, token)
        if isinstance(who, web.Response):
            return who
        request[WHO] = who
        site_visits.ONLINE.seen(who.id)
        return await handler(request)

    return guarded
