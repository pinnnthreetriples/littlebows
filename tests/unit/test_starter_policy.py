import pytest

from shop_bot.db.models.video_starter import VideoStarterPlan
from shop_bot.repos.uow import Uow
from shop_bot.repos.video_starter import COUNT, ENABLED
from shop_bot.services.errors import Notice
from shop_bot.services.fulfil import mark_paid
from shop_bot.services.games.pool import any_playable, load_pool
from shop_bot.services.video_starter import available, capacity, pick
from tests.unit.starter_fakes import BUYER, STARTER, paid, setup
from tests.unit.starter_game_fakes import award, game, reset_locks

pytestmark = pytest.mark.usefixtures("fixed_starter_draw")


@pytest.fixture(autouse=True)
def locks(monkeypatch):
    reset_locks(monkeypatch)


async def test_cached_settings_cannot_freeze_an_outdated_count_at_first_payment(sessionmaker):
    await setup(sessionmaker)
    invoice_id = await paid(sessionmaker)
    async with sessionmaker() as first:
        old = Uow(first)
        assert await old.settings.get_int(COUNT) == 5
        async with sessionmaker() as second:
            fresh = Uow(second)
            await fresh.settings.set(COUNT, "6")
            invoice = await fresh.invoices.get(invoice_id)
            invoice.status = "pending"
            await fresh.commit()
        assert await mark_paid(old, invoice_id)
        await old.commit()
        assert (await first.get(VideoStarterPlan, BUYER)).target_count == 6


async def test_disabled_next_slot_caps_the_gift_before_spending_a_try(sessionmaker):
    await setup(sessionmaker, count=2, ordinary=8)
    game_id, tier_id, _ = await game(sessionmaker, count=3)
    async with sessionmaker() as session:
        uow = Uow(session)
        (await uow.video_starter.resolve([STARTER[1]]))[0].active = False
        await uow.commit()
        assert await capacity(uow, BUYER) == 1
        assert not (await load_pool(uow, tier_id, BUYER)).worth_playing()
        with pytest.raises(Notice):
            await available(uow, BUYER, 2)
    with pytest.raises(Notice, match="Призы закончились"):
        await award(sessionmaker, game_id, "missing-slot")
    async with sessionmaker() as session:
        assert await session.get(VideoStarterPlan, BUYER) is None
        assert (await Uow(session).users.get(BUYER)).game_tries == 20


async def test_unverified_or_duplicate_telegram_identity_cannot_start_a_plan(sessionmaker):
    await setup(sessionmaker)
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.users.touch(BUYER, None, "Player", None)
        links = await uow.video_starter.sequence()
        links[1].file_unique_id = links[0].file_unique_id
        await uow.commit()
        assert await capacity(uow, BUYER) == 0
        with pytest.raises(Notice):
            await pick(uow, BUYER, 1)
        await uow.rollback()
        assert await session.get(VideoStarterPlan, BUYER) is None
        links = await uow.video_starter.sequence()
        links[1].file_unique_id = "restored"
        links[1].file_id = None
        await uow.commit()
        assert await capacity(uow, BUYER) == 0
        with pytest.raises(Notice):
            await pick(uow, BUYER, 1)


async def test_turning_off_new_offers_does_not_hide_existing_starter_only_games(sessionmaker):
    await setup(sessionmaker, ordinary=0)
    game_id, _, _ = await game(sessionmaker)
    await award(sessionmaker, game_id, "start")
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.settings.set(ENABLED, "0")
        await uow.commit()
        assert await any_playable(uow)
        assert await any_playable(uow, BUYER)
        assert not await any_playable(uow, BUYER + 1)
    assert (await award(sessionmaker, game_id, "continue"))[1] == STARTER[1:2]
