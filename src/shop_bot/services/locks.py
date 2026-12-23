"""A lock of this process around handing out videos and playing a game. It is not what keeps
stock and money right.

That is the database's one writer: `uow.video_starter.lock` (or the claim of a paid invoice) is
taken first and held to the commit, in every process, and the balances change by conditional
UPDATEs. `buy_lock` is let go before the commit of a purchase or a gift, so it cannot guard them by
itself; races of purchases, gifts and plays of one player came out right without it (tried
2026-12-23). A new operation needs the writer lock, not this one; one that takes both takes
the writer lock first, or the two wait for each other."""

import asyncio

buy_lock = asyncio.Lock()
