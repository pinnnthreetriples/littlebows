"""The locks every operation that sells stock or moves money for goods takes."""

import asyncio
from weakref import WeakValueDictionary

buy_lock = asyncio.Lock()
_user_locks: WeakValueDictionary[int, asyncio.Lock] = WeakValueDictionary()


def user_lock(user_id: int) -> asyncio.Lock:
    """One lock per buyer: the invoices one person opens (a card, a screen, a second tab) are made
    one after another. It lives as long as somebody holds or waits for it."""
    lock = _user_locks.get(user_id)
    if lock is None:
        lock = _user_locks[user_id] = asyncio.Lock()
    return lock
