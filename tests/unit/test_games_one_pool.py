"""One prize pool for every game: the wheel's first tier. A prize added to it shows and can be won
in the wheel, the mines and the dice alike, a play of any game may ask for its tier, and the
editor's rules count it whichever game is on."""

import asyncio
from datetime import UTC

import pytest

from shop_bot.repos.uow import Uow
from shop_bot.services.errors import Notice
from shop_bot.services.games import editor
from shop_bot.services.games import play as play_module
from shop_bot.services.games.play import play
from shop_bot.services.games.view import state
from tests.sapper_on import sapper_on
from tests.unit.test_games_play import NOW, USER, _rng, _setup

KINDS = ("wheel", "mines", "dice")


@pytest.fixture(autouse=True)
def own_lock(monkeypatch: pytest.MonkeyPatch) -> None:
    """The plays' lock is shared by the whole process; each test's event loop gets its own."""
    monkeypatch.setattr(play_module, "buy_lock", asyncio.Lock())


async def _game_ids(uow: Uow) -> dict[str, int]:
    return {g.kind: g.id for g in await uow.games.games()}


async def test_a_prize_added_to_the_pool_shows_and_is_won_in_every_game(uow: Uow) -> None:
    _, tier_id = await _setup(uow, prizes=((1, 1), (0, 1)), tries=2)
    await sapper_on(uow)
    added = await editor.add_prize(uow, 0, 100, discount=25)
    await uow.games.update_prize(added.id, weight=10**6, paid_weight=10**6)  # it always comes out
    await uow.commit()
    shown = {g["kind"]: g["tiers"] for g in (await state(uow, USER, NOW))["games"]}
    assert set(shown) == set(KINDS)
    for kind in KINDS:
        [tier] = shown[kind]
        assert tier["id"] == tier_id, kind
        assert [p["discount"] for p in tier["prizes"]] == [0, 0, 25], kind
    ids = await _game_ids(uow)
    for n, kind in enumerate(KINDS):
        won = await play(uow, USER, ids[kind], f"won-{kind}", NOW, _rng(), tz=UTC)
        assert (won.free, won.discount, won.prize_id) == (n == 0, 25, added.id), kind
        row = await uow.games.play_by_id(won.play_id)
        assert row is not None and row.tier_id == tier_id, kind


async def test_a_mines_play_with_the_pools_tier_is_accepted(uow: Uow) -> None:
    _, tier_id = await _setup(uow, kind="mines", prizes=((2, 1),))
    await sapper_on(uow)
    mines = (await _game_ids(uow))["mines"]
    res = await play(uow, USER, mines, "m1", NOW, _rng(), tz=UTC, tier_id=tier_id)
    assert (res.videos, res.free) == (2, True)
    assert res.params == {"reveal": [0, 0, 0], "bomb": False}
    pool = await uow.games.main_tier()
    wheel = await uow.games.game_by_kind("wheel")
    assert wheel is not None and pool.id == tier_id and pool.game_id == wheel.id


async def test_the_editor_keeps_the_pool_playable_while_any_game_is_on(uow: Uow) -> None:
    """The wheel is off and the mines are on: the pool still keeps its video and its «Пусто»."""
    await _setup(uow, kind="wheel", enabled=False, prizes=((2, 1), (0, 5)))
    video, empty = await uow.games.prizes((await uow.games.main_tier()).id)
    with pytest.raises(Notice, match="приз с видео"):
        await editor.edit_prize(uow, video, discount=25)
    with pytest.raises(Notice, match="пустой приз"):
        await editor.edit_prize(uow, empty, videos=1)
    with pytest.raises(Notice, match="не меньше 2"):  # the wheel's least, though the wheel is off
        await editor.delete_prize(uow, empty)
    for game in await uow.games.games():
        game.enabled = False
    await editor.edit_prize(uow, video, discount=25)  # nothing is on: nothing to keep
    mines = await editor.game_of(uow, (await _game_ids(uow))["mines"])
    with pytest.raises(Notice, match="приз с видео"):
        await editor.set_enabled(uow, mines, True)
    await editor.edit_prize(uow, video, videos=2)
    await editor.set_enabled(uow, mines, True)
    assert mines.enabled


async def test_an_old_prize_of_a_games_own_tier_is_not_edited(uow: Uow) -> None:
    await _setup(uow)
    dice = await uow.games.game_by_kind("dice")
    assert dice is not None
    own = await uow.games.add_tier(dice.id, "Старый")
    old = await uow.games.add_prize(own.id, 3)
    with pytest.raises(Notice, match="Приз не найден"):
        await editor.prize_of(uow, old.id)
    pool_prize = (await uow.games.prizes((await uow.games.main_tier()).id))[0]
    assert await editor.prize_of(uow, pool_prize.id) is pool_prize
