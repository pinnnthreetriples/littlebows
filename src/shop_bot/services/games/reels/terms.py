"""The terms «Барабаны» take from the rest of the games: the price of a try and what a key of the
secret room wins. Their own editors (games/editor.py, room_editor.py) call `check_terms` before
they write. Apart from the reels' editor, which imports the spin and with it those editors."""

from shop_bot.repos.uow import Uow
from shop_bot.services.errors import Notice
from shop_bot.services.games.economics import MAX_RTP, room_average
from shop_bot.services.games.policy import BOUGHT
from shop_bot.services.games.reels.economics import average, returned

SWITCH = "reels_enabled"
REELS_GENEROUS = (
    "Нельзя: в «Барабанах» купленный билет стал бы возвращать {rtp:.1f}% своей цены, а можно не "
    "больше {limit:.0f}%. Сначала уменьшите там призы или выключите игру."
)


async def terms_now(uow: Uow) -> tuple[float, int]:
    """The average stars of a key of the secret room and the price of a try in stars."""
    sectors = [(s.stars, s.weight) for s in await uow.wallet.sectors()]
    return room_average(sectors), await uow.settings.get_int("game_try_price_stars")


async def check_terms(
    uow: Uow, *, sectors: list[tuple[int, int]] | None = None, price: int | None = None
) -> None:
    """Refuses a new room wheel or price of a try that takes the return of the working game above
    MAX_RTP. Called by the editors of those two before they write."""
    if not await uow.settings.get_bool(SWITCH):
        return
    bought = average(await uow.reels.prizes.all(), BOUGHT)
    key_stars, old_price = await terms_now(uow)
    was = returned(bought, key_stars, old_price)
    now = returned(
        bought,
        key_stars if sectors is None else room_average(sectors),
        old_price if price is None else price,
    )
    if now is None or was is None:
        return  # the terms do not decide whether tries end
    if now > MAX_RTP + 1e-9 and now > was + 1e-9:
        raise Notice(REELS_GENEROUS.format(rtp=now * 100, limit=MAX_RTP * 100))
