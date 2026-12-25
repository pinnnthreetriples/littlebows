"""How long the Mini App's server takes to answer, for the log (journalctl -u littlebows): once an hour one line
says, for every address of /api/ asked in that hour, how many answers there were, the middle one, the slowest of
the usual ones (p95) and the slowest of all, in ms. The address is the route's pattern, never the one asked, and
the line names no player."""

import logging
import time
from collections import deque
from collections.abc import Callable
from dataclasses import dataclass, field

from aiohttp import web

logger = logging.getLogger(__name__)

WINDOW_S = 3600
KEPT = 1000  # the last so many answers of an address make its middle and its p95


@dataclass
class Answers:
    count: int = 0
    slowest: float = 0
    last: deque[float] = field(default_factory=lambda: deque(maxlen=KEPT))


@dataclass
class Times:
    clock: Callable[[], float] = time.monotonic
    since: float | None = None
    by_route: dict[str, Answers] = field(default_factory=dict)

    def add(self, route: str, ms: float) -> None:
        now = self.clock()
        if self.since is None:
            self.since = now
        answers = self.by_route.setdefault(route, Answers())
        answers.count += 1
        answers.slowest = max(answers.slowest, ms)
        answers.last.append(ms)
        if now - self.since >= WINDOW_S:
            self.tell()

    def tell(self) -> None:
        """The line of the time that has passed; the count starts again."""
        if self.since is None:
            return
        minutes = round((self.clock() - self.since) / 60)
        busiest = sorted(self.by_route.items(), key=lambda item: -item[1].count)
        logger.info(
            "Mini App answers in %d min: %s", minutes, "; ".join(_line(*item) for item in busiest)
        )
        self.since, self.by_route = None, {}


def _line(route: str, answers: Answers) -> str:
    ordered = sorted(answers.last)
    middle, usual = (ordered[int(len(ordered) * share)] for share in (0.5, 0.95))
    return f"{route} {answers.count}x {middle:.0f}/{usual:.0f}/{answers.slowest:.0f} ms"


TIMES = web.AppKey("answer_times", Times)


@web.middleware
async def timed(request: web.Request, handler) -> web.StreamResponse:
    """The outermost one: the sign-in and the database's commit are in the time too."""
    resource = request.match_info.route.resource
    if resource is None or not resource.canonical.startswith("/api/"):
        return await handler(request)
    started = time.perf_counter()
    try:
        return await handler(request)
    finally:
        took = (time.perf_counter() - started) * 1000
        request.app[TIMES].add(f"{request.method} {resource.canonical}", took)


async def _last(app: web.Application) -> None:
    app[TIMES].tell()


def install(app: web.Application) -> None:
    app[TIMES] = Times()
    app.on_cleanup.append(_last)
