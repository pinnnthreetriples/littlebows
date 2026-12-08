"""A game prize that is a try: it goes to the won tries (`bonus_tries`) in the play's own transaction, sends
nothing, never counts as something to open the game for, and the editor keeps it apart from videos."""

import asyncio
from datetime import UTC

import pytest

from shop_bot.db.models.games import GamePrize
from shop_bot.handlers.admin.game_ask import parse_prize, prize_line, videos_word
from shop_bot.repos.uow import Uow
from shop_bot.services.errors import Notice
from shop_bot.services.games import editor
from shop_bot.services.games import play as play_module
from shop_bot.services.games.play import play
from shop_bot.services.games.pool import Pool, any_playable, drawable_prizes
from shop_bot.services.games.prize import label_of, prize_label, prize_name
from shop_bot.services.i18n import using
from tests.unit.test_games_play import LINKS, NOW, USER, _counts, _rng, _setup, _tries


@pytest.fixture(autouse=True)
def own_lock(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(play_module, "buy_lock", asyncio.Lock())


async def _only_try_wins(uow: Uow, tries: int = 0, links: int = 10) -> tuple[int, int]:
    """A wheel with a prize of videos that practically never wins and a try that always does."""
    game_id, tier_id = await _setup(uow, prizes=((2, 1),), tries=tries, links=links)
    await uow.games.add_prize(tier_id, 0, 1_000_000, tries_count=1)
    await uow.commit()
    return game_id, tier_id


async def test_a_won_try_is_added_to_the_won_tries_without_an_order(uow: Uow) -> None:
    game_id, _ = await _only_try_wins(uow)
    res = await play(uow, USER, game_id, "t1", NOW, _rng(), tz=UTC)
    assert (res.videos, res.tries, res.order_id, res.price_cents, res.free) == (0, 1, None, 0, True)
    assert await _tries(uow) == 1
    user = await uow.users.get(USER)
    assert user is not None and (user.bonus_tries, user.game_tries) == (1, 0)
    assert await _counts(uow) == (0, 1)  # no order, one play
    row = await uow.games.play_by_id(res.play_id)
    assert row is not None and (row.tries_count, row.videos_count) == (1, 0)
    assert await uow.videos.issued(USER) == []


async def test_a_prize_of_three_tries_adds_three(uow: Uow) -> None:
    game_id, tier_id = await _setup(uow, prizes=((2, 1),), links=10)
    await uow.games.add_prize(tier_id, 0, 1_000_000, tries_count=3)
    await uow.commit()
    res = await play(uow, USER, game_id, "t3", NOW, _rng(), tz=UTC)
    assert (res.videos, res.tries, res.free) == (0, 3, True)
    assert await _tries(uow) == 3
    again = await play(uow, USER, game_id, "t3", NOW, _rng(), tz=UTC)
    assert again.replayed and await _tries(uow) == 3


async def test_the_won_try_can_be_played_in_another_game_on_the_same_day(uow: Uow) -> None:
    game_id, _ = await _only_try_wins(uow)
    mines = await uow.games.game_by_kind("mines")
    assert mines is not None
    await play(uow, USER, game_id, "t1", NOW, _rng(), tz=UTC)
    await play(uow, USER, mines.id, "m1", NOW, _rng(), tz=UTC)  # mines' own free try
    paid = await play(uow, USER, mines.id, "m2", NOW, _rng(), tz=UTC)  # the won try
    assert (paid.free, await _tries(uow)) == (False, 0)


async def test_a_paid_play_that_wins_a_try_gets_it_back(uow: Uow) -> None:
    game_id, _ = await _only_try_wins(uow, tries=1)
    await play(uow, USER, game_id, "a", NOW, _rng(), tz=UTC)  # the free try: +1
    paid = await play(uow, USER, game_id, "b", NOW, _rng(), tz=UTC)  # spends 1, wins 1
    assert (paid.free, paid.tries, await _tries(uow)) == (False, 1, 2)


async def test_a_replayed_request_credits_the_try_once(uow: Uow) -> None:
    game_id, _ = await _only_try_wins(uow)
    first = await play(uow, USER, game_id, "same", NOW, _rng(), tz=UTC)
    again = await play(uow, USER, game_id, "same", NOW, _rng(), tz=UTC)
    assert again.replayed and again.tries == first.tries == 1
    assert await _tries(uow) == 1


async def test_a_try_prize_is_drawable_with_an_empty_archive(uow: Uow) -> None:
    _, tier_id = await _only_try_wins(uow)
    await uow.videos.remove_links(LINKS)
    await uow.commit()
    drawable = await drawable_prizes(uow, await uow.games.prizes(tier_id))
    assert [(p.videos_count, p.tries_count) for p in drawable] == [(0, 1)]


def test_only_videos_make_a_game_worth_playing() -> None:
    video = GamePrize(id=1, tier_id=1, videos_count=1, tries_count=0, weight=1)
    a_try = GamePrize(id=2, tier_id=1, videos_count=0, tries_count=1, weight=5)
    empty = GamePrize(id=3, tier_id=1, videos_count=0, tries_count=0, weight=5)
    assert Pool([a_try, empty], [a_try, empty]).worth_playing() is False
    assert Pool([video, a_try], [video, a_try]).worth_playing() is True
    assert Pool([video, a_try], [a_try]).worth_playing() is False  # no videos in the archive


def test_a_try_ranks_between_empty_and_videos() -> None:
    video = GamePrize(id=1, tier_id=1, videos_count=1, tries_count=0, weight=1)
    a_try = GamePrize(id=2, tier_id=1, videos_count=0, tries_count=1, weight=1)
    empty = GamePrize(id=3, tier_id=1, videos_count=0, tries_count=0, weight=1)
    ranks = Pool([video, a_try, empty], []).ranks()
    assert (ranks[3], ranks[2], ranks[1]) == (0, 1, 2)


async def test_a_game_of_tries_alone_is_not_playable(uow: Uow) -> None:
    await _only_try_wins(uow)
    for game in await uow.games.games():
        if game.kind != "wheel":
            game.enabled = False
    await uow.commit()
    assert await any_playable(uow) is True  # a prize of videos is drawable
    await uow.videos.remove_links(LINKS)
    await uow.commit()
    assert await any_playable(uow) is False  # only a try is left to win: nothing to open


def test_the_names_of_a_try_prize() -> None:
    assert prize_name(0, 1) == "🎟 Попытка"
    assert prize_name(0) == "Пусто" and prize_name(3, 1) == "3 видео"
    assert prize_label(0, "Бонус", {"en": "Bonus"}, tries=1) == "Бонус"
    with using("en"):
        assert prize_name(0, 1) == "🎟 Try"
    assert label_of(GamePrize(videos_count=0, tries_count=1, title=None, titles={})) == "🎟 Попытка"
    assert prize_name(0, 3) == "🎟 Попытки ×3"
    with using("en"):
        assert prize_name(0, 3) == "🎟 Tries ×3"


def test_the_bot_admin_reads_a_try_prize() -> None:
    assert parse_prize("5") == (5, 0, 0) and parse_prize("0") == (0, 0, 0)
    assert parse_prize(" Попытка ") == (0, 1, 0) and parse_prize("🎟") == (0, 1, 0)
    with pytest.raises(Notice):
        parse_prize("много")
    assert videos_word(0, 1) == "🎟 попытка" and videos_word(2, 0) == "2 видео"
    assert prize_line(0, 4, 8, None, 1) == "🎟 Попытка · вес 4 · 50.0%"
    assert videos_word(0, 3) == "🎟 попыток: 3"
    assert prize_line(0, 4, 8, None, 3) == "🎟 Попыток: 3 · вес 4 · 50.0%"


async def test_the_editor_keeps_videos_and_a_try_apart(uow: Uow) -> None:
    game_id, tier_id = await _setup(uow, prizes=((2, 1), (1, 1), (0, 1)))  # and «Пусто»
    game = await editor.game_of(uow, game_id)
    first, _second, _empty = await uow.games.prizes(tier_id)
    await editor.edit_prize(uow, game, first, tries=1)  # a try alone: it was 2 videos
    assert (first.videos_count, first.tries_count) == (0, 1)
    await editor.edit_prize(uow, game, first, videos=3)  # videos alone: the try goes
    assert (first.videos_count, first.tries_count) == (3, 0)
    with pytest.raises(Notice, match="или видео, или попытку"):
        await editor.edit_prize(uow, game, first, videos=3, tries=1)
    with pytest.raises(Notice, match="или видео, или попытку"):
        await editor.add_prize(uow, game, 2, 1, tries=1)
    added = await editor.add_prize(uow, game, 0, 7, tries=5)
    assert (added.videos_count, added.tries_count) == (0, 5)
    await editor.edit_prize(uow, game, added, videos=0, tries=0)  # empty
    assert (added.videos_count, added.tries_count) == (0, 0)


async def test_the_last_prize_of_videos_cannot_become_a_try(uow: Uow) -> None:
    game_id, tier_id = await _setup(uow, prizes=((2, 1),))
    game = await editor.game_of(uow, game_id)
    (only,) = await uow.games.prizes(tier_id)
    with pytest.raises(Notice, match="приз с видео"):
        await editor.edit_prize(uow, game, only, tries=1)


async def test_moving_a_prize_takes_its_try_along(uow: Uow) -> None:
    _, tier_id = await _only_try_wins(uow)
    video, _a_try = await uow.games.prizes(tier_id)
    await editor.move_prize(uow, video, 1)
    after = await uow.games.prizes(tier_id)
    assert [(p.videos_count, p.tries_count) for p in after] == [(0, 1), (2, 0)]
