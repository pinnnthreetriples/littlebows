import asyncio
import logging
import time

import httpx

logger = logging.getLogger(__name__)

CBR_URL = "https://www.cbr-xml-daily.ru/daily_json.js"
CACHE_SECONDS = 3600
RETRY_SECONDS = 600


class RateCache:
    """The CBR rate is fetched in the background: screens never wait for the network and
    show dollars only until the first rate arrives."""

    def __init__(self) -> None:
        self.value: float | None = None
        self.fetched_at = 0.0
        self.failed_at: float | None = None
        self.task: asyncio.Task[None] | None = None

    def _due(self, now: float) -> bool:
        if self.value is not None and now - self.fetched_at < CACHE_SECONDS:
            return False
        return self.failed_at is None or now - self.failed_at >= RETRY_SECONDS

    async def cbr_usd(self) -> float | None:
        if self._due(time.monotonic()) and (self.task is None or self.task.done()):
            self.task = asyncio.create_task(self._refresh())
        return self.value

    async def _refresh(self) -> None:
        try:
            async with httpx.AsyncClient(timeout=10.0) as client:
                resp = await client.get(CBR_URL)
            self.value = float(resp.json()["Valute"]["USD"]["Value"])
            self.fetched_at, self.failed_at = time.monotonic(), None
        except (httpx.HTTPError, KeyError, TypeError, ValueError) as error:
            self.failed_at = time.monotonic()
            logger.warning("CBR rate unavailable: %s", error)


RATES = RateCache()
