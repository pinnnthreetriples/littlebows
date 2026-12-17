"""Everything the common payment flow can sell. Add a kind here to sell something new."""

from shop_bot.repos.uow import Uow
from shop_bot.services.errors import Notice
from shop_bot.services.games.tries import KIND as GAME_TRIES
from shop_bot.services.games.wallet import KIND as GAME_STARS
from shop_bot.services.i18n import mark, t
from shop_bot.services.payables import Kind, Payable
from shop_bot.services.premium import KIND as PREMIUM
from shop_bot.services.tariffs import KIND as TARIFFS
from shop_bot.services.videos import KIND as VIDEOS

KINDS: dict[str, Kind] = {
    kind.key: kind for kind in (VIDEOS, TARIFFS, GAME_TRIES, PREMIUM, GAME_STARS)
}
BY_CODE: dict[int, Kind] = {kind.code: kind for kind in KINDS.values()}
GONE = mark("Этот товар больше недоступен.")


def kind_by_code(code: int) -> Kind:
    kind = BY_CODE.get(code)
    if kind is None:
        raise Notice(t(GONE))
    return kind


async def quote_for(uow: Uow, user_id: int, kind_key: str, item: int) -> Payable:
    kind = KINDS[kind_key]
    payable = await kind.quote(uow, item)
    if kind.check is not None:
        await kind.check(uow, user_id, item)
    return payable
