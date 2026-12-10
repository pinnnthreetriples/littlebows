"""The default prize pools, the draw over them and the owner's prize names."""

from collections import Counter

import pytest
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.games import GamePrize, GameTier
from shop_bot.repos.uow import Uow
from shop_bot.services import auto_translate
from shop_bot.services.games.prize import prize_label, prize_name
from shop_bot.services.games.roll import pick_prize
from shop_bot.services.i18n import LANGS, using
from shop_bot.services.seed_data import PRIZES, TRY_PRIZES
from tests.handlers.harness import TEST_TOKEN
from tests.unit.test_games_roll import seeded


def _pool() -> list[GamePrize]:
    return [
        GamePrize(id=i, tier_id=1, videos_count=v, weight=w) for i, (v, w) in enumerate(PRIZES, 1)
    ]


def test_the_wheel_has_eight_sectors_empty_and_one_video_are_frequent_ten_is_rare() -> None:
    assert [v for v, _ in PRIZES] == [0, 1, 1, 2, 2, 3, 5, 10]
    total = sum(w for _, w in PRIZES)
    common = sum(w for v, w in PRIZES if v <= 1)
    assert common / total >= 0.8
    assert PRIZES[-1] == (10, 1) and min(w for _, w in PRIZES) == 1  # ten videos: the rarest


def test_a_try_gives_under_a_video_on_average() -> None:
    total = sum(w for _, w in PRIZES)
    assert total == 100
    assert sum(v * w for v, w in PRIZES) / total == pytest.approx(0.83)


def test_the_pool_has_an_empty_prize() -> None:
    assert PRIZES[0][0] == 0


async def test_a_new_database_has_one_pool_for_every_game(uow: Uow) -> None:
    """The seed makes the prizes once, on the wheel; dice and mines draw from the same tier."""
    pool = await uow.games.main_tier()
    wheel = await uow.games.game_by_kind("wheel")
    assert wheel is not None and pool.game_id == wheel.id
    prizes = await uow.games.prizes(pool.id)
    assert [(p.videos_count, p.weight) for p in prizes[: len(PRIZES)]] == list(PRIZES)
    assert [(p.tries_count, p.weight) for p in prizes[len(PRIZES) :]] == list(TRY_PRIZES)
    games = await uow.games.games()
    assert [g.kind for g in games] == ["wheel", "dice", "mines"]
    tiers = await uow.games.tiers_of([g.id for g in games])
    assert all([t.id for t in found] == [pool.id] for found in tiers.values())
    count = select(func.count()).select_from(GameTier)
    assert await uow.session.scalar(count) == 1  # no tier of its own for dice or mines


def test_the_draw_follows_the_default_weights() -> None:
    rng = seeded(2026)
    prizes = _pool()
    drawn = Counter(pick_prize(prizes, rng).id for _ in range(20000))
    for prize in prizes:
        assert drawn[prize.id] / 20000 == pytest.approx(prize.weight / 100, abs=0.012)


def test_a_prize_is_named_by_its_videos_or_by_the_owner_in_every_language() -> None:
    assert (prize_name(0), prize_name(1), prize_name(7)) == ("Пусто", "1 видео", "7 видео")
    titles = {"en": "Jackpot", "de": "Hauptpreis"}
    assert prize_label(10, None, titles) == "10 видео"
    assert prize_label(10, "Джекпот", titles) == "Джекпот"
    with using("de"):
        assert prize_label(10, "Джекпот", titles) == "Hauptpreis"
        assert prize_label(0) == "Leer"
    with using("fr"):  # no French name: English, which every language falls back to
        assert prize_label(10, "Джекпот", titles) == "Jackpot"
    with using("tr"):
        assert prize_label(10, "Джекпот", {}) == "Джекпот"  # nothing translated yet


async def _prize(maker: async_sessionmaker, title: str | None) -> int:
    async with maker() as session:
        uow = Uow(session)
        tier = await uow.games.main_tier()
        prize = await uow.games.add_prize(tier.id, 10, 1, title)
        await uow.commit()
        return prize.id


async def test_a_prize_name_is_translated_into_every_language(
    sessionmaker: async_sessionmaker,
) -> None:
    config = Settings(bot_token=TEST_TOKEN)
    prize_id = await _prize(sessionmaker, "Джекпот")
    assert await auto_translate.run_one(sessionmaker, config, "prize", (prize_id,)) == "ok"
    async with sessionmaker() as session:
        prize = await Uow(session).games.prize(prize_id)
        assert prize is not None
        assert set(prize.titles) == set(LANGS) - {"ru"}
        assert prize.titles["de"] == "de: Джекпот"


async def test_a_name_changed_meanwhile_keeps_the_new_one_clean(
    sessionmaker: async_sessionmaker,
) -> None:
    prize_id = await _prize(sessionmaker, "Старое")
    async with sessionmaker() as session:
        uow = Uow(session)
        await auto_translate.KINDS["prize"].write(
            uow, (prize_id,), "stale-hash", {"de": {"text": "alt", "entities": []}}
        )
        prize = await uow.games.prize(prize_id)
        assert prize is not None and prize.titles == {}


async def test_a_prize_without_a_name_has_nothing_to_translate(
    sessionmaker: async_sessionmaker,
) -> None:
    config = Settings(bot_token=TEST_TOKEN)
    prize_id = await _prize(sessionmaker, None)
    assert await auto_translate.run_one(sessionmaker, config, "prize", (prize_id,)) == "ok"
    assert ("prize", (prize_id,)) not in await auto_translate.every_text(sessionmaker)
    named = await _prize(sessionmaker, "Имя")
    assert ("prize", (named,)) in await auto_translate.every_text(sessionmaker)
