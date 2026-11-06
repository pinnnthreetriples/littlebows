"""The one lock every operation that sells stock or moves money for goods takes."""

import asyncio

buy_lock = asyncio.Lock()
