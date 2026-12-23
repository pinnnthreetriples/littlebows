"""Signs of life of the bot's two endless loops, read by /healthz (webapp/health.py). A loop beats at
the start of every turn: one whose turns fail is alive, one that died or hangs falls silent."""

import time
from dataclasses import dataclass

START = 60.0  # s a loop has for its first beat: it needs none of Telegram or the database for it


@dataclass
class Heartbeat:
    limit: float  # s between two beats of a loop that works, at the very most
    at: float | None = None  # time.monotonic() of the last beat

    def beat(self) -> None:
        self.at = time.monotonic()

    def alive(self, since: float) -> bool:
        """`since`: when the bot started; until the first beat after it the loop has START."""
        now = time.monotonic()
        if self.at is None or self.at < since:
            return now - since < START
        return now - self.at < self.limit


# The longest honest turn of the background job (services/jobs.py) is about 310 requests to Telegram:
# 25 videos, 20 notices and 20 of their timers, 20 newcomers' messages, 120 reminders, 20 withdrawal
# notices, 20 menus (most take one request, some two), and the alerts to the admins. Slow answers of
# 5 s each make 26 minutes; the waits Telegram asks for (30 s twice), CryptoBot (20 s), the payments
# check (30 s) and the pause between turns (30 s) make 2.5 more. A Telegram that lets every request
# run into its 60 s passes the limit: by then paid orders have waited half an hour, which is news.
JOBS = Heartbeat(limit=30 * 60)
# The video dispatcher (services/video_dispatch.py) looks at least every 10 s. With every worker busy
# it waits for the first to end: one request of at most 30 s and a few database writes, each of which
# may wait 15 s for a lock.
VIDEOS = Heartbeat(limit=5 * 60)
