"""The settings «Барабаны» were spun by, kept for ever: an edit of the prizes writes over the old
weights, and without them nobody could tell what a table really gave (reels/report.py).

A spin names its row of `reel_configs`. The row holds the prizes, the limits, the price of a try and
what a key of the secret room wins on average. It is found by a digest of all that, so whatever
editor changed any of it, the first spin after the change adds a row and no editor has to
remember to."""

import hashlib
import json
from collections.abc import Sequence

from shop_bot.db.models.reels import ReelConfig, ReelPrize
from shop_bot.repos.uow import Uow
from shop_bot.services.games.reels import fund, gears, limits
from shop_bot.services.games.reels.terms import terms_now

FIELDS = ("id", "kind", "amount", "symbol", "length", "rows", "weight", "paid_weight")
SETTINGS = (*limits.KEYS.values(), fund.BIG_STARS, fund.FUND_PCT, gears.SWITCH)


async def config_of(uow: Uow, prizes: Sequence[ReelPrize]) -> int:
    """The id of the settings now. Called under the spin's writer lock: a new row is added once."""
    terms = await terms_now(uow)
    data = {
        "prizes": [{field: getattr(prize, field) for field in FIELDS} for prize in prizes],
        "settings": await uow.settings.many(SETTINGS),
        "key_stars": terms.key_stars,
        "price": terms.price,
    }
    digest = hashlib.sha256(json.dumps(data, sort_keys=True).encode()).hexdigest()
    known = await uow.reels.spins.config(digest)
    if known is None:
        known = ReelConfig(
            digest=digest,
            price=terms.price,
            key_stars=terms.key_stars,
            prizes=data["prizes"],
            settings=data["settings"],
        )
        uow.add(known)
        await uow.flush()
    return known.id
