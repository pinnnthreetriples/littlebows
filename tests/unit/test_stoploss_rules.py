"""The weekly correction's arithmetic (services/games/stoploss.py)."""

import pytest

from shop_bot.db.models.games import GamePrize
from shop_bot.services.games.stoploss import HIGH, LOW, factor_after, weights


def test_a_week_that_gave_too_much_lowers_the_factor_and_a_stingy_one_raises_it() -> None:
    assert factor_after(1.0, 0.5, 0.625) == pytest.approx(0.8)
    assert factor_after(1.0, 0.5, 0.4) == pytest.approx(1.25)
    assert factor_after(0.8, 0.5, 0.5) == pytest.approx(0.8)  # on target: as it was


def test_the_factor_stays_within_its_bounds() -> None:
    assert factor_after(1.0, 0.5, 5.0) == LOW
    assert factor_after(1.0, 0.5, 0.01) == HIGH
    assert factor_after(1.0, 0.5, 0.0) == HIGH  # nothing was given back


def test_only_the_videos_of_a_bought_try_are_scaled() -> None:
    empty = GamePrize(videos_count=0, tries_count=0, discount_pct=0)
    one_try = GamePrize(videos_count=0, tries_count=1, discount_pct=0)
    video = GamePrize(videos_count=1, tries_count=0, discount_pct=0)
    ten = GamePrize(videos_count=10, tries_count=0, discount_pct=0)
    off = GamePrize(videos_count=5, tries_count=0, discount_pct=0)
    prizes, drawn = [empty, one_try, video, ten, off], [550, 250, 30, 1, 0]
    assert weights(prizes, drawn, 0.5) == (550, 250, 15, 1, 0)  # the last unit is kept, 0 stays 0
    assert weights(prizes, drawn, 1.5) == (550, 250, 45, 2, 0)
    assert weights(prizes, drawn, 1.0) == tuple(drawn)
