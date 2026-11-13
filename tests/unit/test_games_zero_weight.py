"""A prize the players see at 0% (weight 0) never comes out with a bought try either: the editor
of the bot and of the Mini App (services/games/editor.py) keeps its weight for bought tries at 0.
A prize the players see may still have 0 for bought tries."""

import pytest

from shop_bot.repos.uow import Uow
from shop_bot.services.errors import Notice
from shop_bot.services.games import editor
from tests.unit.test_games_play import _setup


async def _game(uow: Uow):
    game_id, tier_id = await _setup(uow, prizes=((0, 50), (2, 10)))
    game = await editor.game_of(uow, game_id)
    hidden = await uow.games.add_prize(tier_id, 3, 0, paid_weight=0)
    await uow.commit()
    return game, hidden


async def test_a_new_prize_of_weight_0_cannot_have_a_weight_for_bought_tries(uow: Uow) -> None:
    game, _ = await _game(uow)
    with pytest.raises(Notice, match="вес 0"):
        await editor.add_prize(uow, game, 1, 0, paid_weight=5)
    added = await editor.add_prize(uow, game, 1, 0)  # without one: 0 like the weight
    assert added.paid_weight == 0


async def test_a_prize_of_weight_0_keeps_0_for_bought_tries(uow: Uow) -> None:
    game, hidden = await _game(uow)
    with pytest.raises(Notice, match="вес 0"):
        await editor.edit_prize(uow, game, hidden, paid_weight=5)
    assert hidden.paid_weight == 0
    await editor.edit_prize(uow, game, hidden, weight=5, paid_weight=7)  # shown again: allowed
    assert (hidden.weight, hidden.paid_weight) == (5, 7)
    with pytest.raises(Notice, match="вес 0"):
        await editor.edit_prize(uow, game, hidden, weight=0)
    assert hidden.weight == 5


async def test_a_shown_prize_may_have_0_for_bought_tries(uow: Uow) -> None:
    game, _ = await _game(uow)
    prize = await editor.add_prize(uow, game, 4, 10, paid_weight=0)
    await editor.edit_prize(uow, game, prize, paid_weight=0)
    assert (prize.weight, prize.paid_weight) == (10, 0)
