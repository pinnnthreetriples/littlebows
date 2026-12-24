"""«📒 Журнал»: every change of «Барабаны» leaves a row saying who changed what."""

from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.repos.uow import Uow
from shop_bot.services.admin_journal import watch
from shop_bot.services.games.reels import editor
from tests.journal_rows import journal
from tests.reels_setup import prize, setup

ADMIN = 7


async def test_changes_of_the_reels_are_told(sessionmaker: async_sessionmaker) -> None:
    async with sessionmaker() as session:
        uow = Uow(session)
        await setup(uow, prize("empty", 0, 91, 91))
        await uow.wallet.set_sectors([(0, 1), (10, 1)])
        await uow.commit()
        watch(uow, ADMIN)
        joker = await editor.add_prize(uow, "stars", 5, "s7", 3, 1, 9, 9)
        clock = await editor.add_prize(uow, "coupon", 20, "s5", 4, 2, 1, 0)
        await editor.edit_prize(uow, joker, weight=7)
        await editor.edit_prize(uow, joker, weight=7)  # the same: no row
        await editor.delete_prize(uow, clock)
        await editor.set_setting(uow, "reels_big_stars", 300)
        await editor.set_gears(uow, False)
        await uow.commit()
        number = joker.id
    was, now = (f"5 ⭐, 3 в ряд ×1 (🃏 Джокер), вес {n}, для купленных 9" for n in (9, 7))
    gone = "«Барабаны»: купон 20%, 4 в ряд ×2 (⌚ Часы), вес 1, для купленных 0"
    assert await journal(sessionmaker) == [
        (ADMIN, "prize_add", f"«Барабаны»: {was}", "", ""),
        (ADMIN, "prize_add", gone, "", ""),
        (ADMIN, "prize_edit", f"«Барабаны»: приз №{number}", was, now),
        (ADMIN, "prize_delete", gone, "", ""),
        (ADMIN, "setting", "«Барабаны»: крупный приз от", "0 ⭐", "300 ⭐"),
        (ADMIN, "setting", "«Барабаны»: «Лови шестерёнки»", "включено", "выключено"),
    ]
