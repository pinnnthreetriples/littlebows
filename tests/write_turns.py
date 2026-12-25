"""SQLite with a queue for its one writer.

SQLite makes a connection that waits for the write lock sleep, up to 100 ms at a time, and does not
wake it when the lock is free: in a test where eight workers write at once, thousands of times, most
of the time is that sleep. Here a connection waits for the writer before it in a queue and goes on at
once. SQLite still takes its own lock after it: a write it would refuse is refused here as well.
Until `queued` is set, SQLite's own wait does the work, as in the bot."""

import sqlite3
import threading
from typing import Any

from shop_bot.db.session import _Connection

WAIT = 60.0  # seconds in the queue; SQLite's own wait and its «database is locked» come after it
WRITES = ("INSERT", "UPDATE", "DELETE", "REPLACE")  # what Python's sqlite3 opens a transaction for


class _Cursor(sqlite3.Cursor):
    def execute(self, sql: str, *args: Any) -> sqlite3.Cursor:
        self.connection.before(sql)
        return super().execute(sql, *args)

    def executemany(self, sql: str, *args: Any) -> sqlite3.Cursor:
        self.connection.before(sql)
        return super().executemany(sql, *args)


class _Queued(_Connection):
    turn: threading.Lock
    queued = False
    writing = False

    def cursor(self, *_args: Any, **_kwargs: Any) -> Any:
        return super().cursor(_Cursor)

    def before(self, sql: str) -> None:
        if self.queued and not self.writing and sql.lstrip()[:7].upper().startswith(WRITES):
            self.writing = self.turn.acquire(timeout=WAIT)

    def commit(self) -> None:
        super().commit()  # one that fails keeps SQLite's lock, and the turn with it
        self._next()

    def rollback(self) -> None:
        super().rollback()
        self._next()

    def close(self) -> None:
        super().close()
        self._next()

    def _next(self) -> None:
        if self.writing:
            self.writing = False
            self.turn.release()


def queued_writers() -> type[_Queued]:
    """A connection class with a queue of its own, for the connections of one database."""
    return type("Queued", (_Queued,), {"turn": threading.Lock()})
