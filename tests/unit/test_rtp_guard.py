"""RTP guard refuses endless respin chains and lossy economies before saving or opening."""

import pytest

from shop_bot.db.models.games import GamePrize
from shop_bot.repos.uow import Uow
from shop_bot.services.errors import Notice
from shop_bot.services.games import editor, new_game, room_editor
from shop_bot.services.games.economics import check_live_rtp, check_rtp, paid_rtp, room_average


def _prize(videos: int = 0, tries: int = 0, weight: int = 1, paid_weight: int | None = None):
    return GamePrize(
        tier_id=1,
        videos_count=videos,
        tries_count=tries,
        discount_pct=0,
        weight=weight,
        paid_weight=weight if paid_weight is None else paid_weight,
    )


def test_paid_rtp_and_room_average() -> None:
    # Proposed economy from audit (~59.39%), weights scaled by 10 to keep integers
    prizes = [
        _prize(0, 0, 580),
        _prize(0, 1, 170),
        _prize(1, 0, 220),
        _prize(5, 0, 25),
        _prize(10, 0, 5),
    ]
    room = [(10, 350), (20, 280), (30, 170), (50, 120), (100, 65), (300, 15)]
    assert room_average(room) == pytest.approx(31.2)
    rtp = paid_rtp(prizes, room, spin_price=25)
    assert rtp is not None and rtp == pytest.approx(0.5939277, rel=1e-4)
    check_rtp(prizes, room, spin_price=25)


def test_check_rtp_refuses_endless_chain_and_high_rtp() -> None:
    endless = [_prize(0, 1, 100)]
    with pytest.raises(Notice, match="бесконечный цикл"):
        check_rtp(endless, [(10, 100)], spin_price=25)

    lossy = [_prize(1, 0, 100)]
    with pytest.raises(Notice, match="превышает лимит"):
        check_rtp(lossy, [(50, 100)], spin_price=25)


async def test_save_room_wheel_refuses_lossy_config_and_writes_nothing(uow: Uow) -> None:
    tier = await uow.games.main_tier()
    for p in await uow.games.prizes(tier.id):
        await uow.games.delete_prize(p.id)
    await uow.games.add_prize(tier.id, videos_count=1, weight=50, paid_weight=50)
    await uow.games.add_prize(tier.id, videos_count=0, weight=50, paid_weight=50)
    await uow.wallet.set_sectors([(10, 1), (0, 3), (5, 2), (2, 4)])
    await uow.settings.set("game_try_price_stars", "25")
    await uow.commit()

    lossy_room = [(100, 1), (100, 1), (100, 1), (100, 1)]
    with pytest.raises(Notice, match="превышает лимит"):
        await room_editor.save_room_wheel(uow, lossy_room, 25, [50, 100])
    assert [(s.stars, s.weight) for s in await uow.wallet.sectors()] == [
        (10, 1),
        (0, 3),
        (5, 2),
        (2, 4),
    ]

    with pytest.raises(Notice, match="превышает лимит"):
        await room_editor.save_room_wheel(uow, [(10, 1), (10, 1), (10, 1), (10, 1)], 5, [50, 100])
    assert await uow.settings.get_int("game_try_price_stars") == 25


async def test_editor_guards_when_new_game_is_open(uow: Uow) -> None:
    tier = await uow.games.main_tier()
    for p in await uow.games.prizes(tier.id):
        await uow.games.delete_prize(p.id)
    v_prize = await uow.games.add_prize(tier.id, videos_count=1, weight=20, paid_weight=20)
    await uow.games.add_prize(tier.id, videos_count=0, weight=80, paid_weight=80)
    await uow.wallet.set_sectors([(50, 1), (50, 1), (50, 1), (50, 1)])
    await uow.settings.set("game_try_price_stars", "25")
    await uow.settings.set(new_game.SWITCH, "1")
    await uow.commit()

    with pytest.raises(Notice, match="превышает лимит"):
        await editor.set_try_price(uow, stars=10)
    assert await uow.settings.get_int("game_try_price_stars") == 25

    with pytest.raises(Notice, match="превышает лимит"):
        await editor.edit_prize(uow, v_prize, weight=80, paid_weight=80)
    assert v_prize.paid_weight == 20

    with pytest.raises(Notice, match="превышает лимит"):
        await editor.add_prize(uow, videos=5, weight=50, paid_weight=50)

    with pytest.raises(Notice, match="бесконечный цикл"):
        await editor.add_prize(uow, videos=0, tries=5, weight=50, paid_weight=50)


async def test_check_live_rtp_blocks_opening_lossy_economy(uow: Uow) -> None:
    tier = await uow.games.main_tier()
    for p in await uow.games.prizes(tier.id):
        await uow.games.delete_prize(p.id)
    await uow.games.add_prize(tier.id, videos_count=5, weight=50, paid_weight=50)
    await uow.games.add_prize(tier.id, videos_count=0, weight=50, paid_weight=50)
    await uow.wallet.set_sectors([(100, 1), (100, 1), (100, 1), (100, 1)])
    await uow.settings.set("game_try_price_stars", "25")
    await uow.commit()

    with pytest.raises(Notice, match="превышает лимит"):
        await check_live_rtp(uow)
