"""The scenario's video: a random 🎁 video of the beginners' order the newbie has not got; nothing
marked gives the first of the order; the offer goes on after it."""

from datetime import UTC

import pytest

from shop_bot.db.models.shop import Order
from shop_bot.repos.uow import Uow
from shop_bot.services.games.play import play
from shop_bot.services.video_starter import pick_gift
from tests.limits_off import set_enabled
from tests.unit.starter_fakes import BUYER, ORDINARY, STARTER, buy, setup
from tests.unit.starter_game_fakes import NOW, reset_locks
from tests.unit.test_games_roll import seeded


@pytest.fixture(autouse=True)
def locks(monkeypatch):
    reset_locks(monkeypatch)


async def mark(maker, *urls: str) -> None:
    async with maker() as session:
        uow = Uow(session)
        for link in await uow.video_starter.resolve(list(urls)):
            assert await uow.video_starter.toggle_gift(link.id) is True
        await uow.commit()


async def gift(maker, user_id: int = BUYER) -> list[str]:
    async with maker() as session:
        uow = Uow(session)
        await uow.users.touch(user_id, None, "Player", None)
        links = await pick_gift(uow, user_id, 1)
        await uow.videos.issue(user_id, None, links)
        await uow.commit()
        return [link.url for link in links]


async def test_nothing_marked_gives_the_first_of_the_order(sessionmaker) -> None:
    await setup(sessionmaker)
    assert await gift(sessionmaker) == STARTER[:1]
    assert await buy(sessionmaker) == STARTER[1:2]


async def test_a_marked_video_comes_first_and_the_offer_goes_on(sessionmaker) -> None:
    await setup(sessionmaker)
    await mark(sessionmaker, STARTER[2], STARTER[4])
    got = await gift(sessionmaker)
    assert got[0] in (STARTER[2], STARTER[4])
    rest = [url for url in STARTER[:5] if url != got[0]]
    assert await buy(sessionmaker, count=2) == rest[:2]


async def test_a_marked_video_the_player_has_is_not_given_again(sessionmaker) -> None:
    await setup(sessionmaker)
    assert await buy(sessionmaker) == STARTER[:1]  # an old buyer: their plan is on
    await mark(sessionmaker, STARTER[0])
    assert await gift(sessionmaker) == STARTER[1:2]  # the usual next video


async def test_a_mark_outside_the_offer_cannot_replace_a_starter_video(sessionmaker) -> None:
    await setup(sessionmaker, count=3)
    await mark(sessionmaker, STARTER[4])
    assert await gift(sessionmaker) == STARTER[:1]
    assert await gift(sessionmaker) == STARTER[1:2]
    assert await buy(sessionmaker) == STARTER[2:3]


async def test_a_buyer_whose_offer_ended_gets_a_marked_video_they_lack(sessionmaker) -> None:
    await setup(sessionmaker, count=2)
    await buy(sessionmaker, count=2)
    await mark(sessionmaker, STARTER[3])
    assert await gift(sessionmaker) == STARTER[3:4]
    assert (await gift(sessionmaker))[0] in ORDINARY  # the 🎁 one is theirs now


async def test_the_marks_survive_a_new_order(sessionmaker) -> None:
    await setup(sessionmaker)
    await mark(sessionmaker, STARTER[1])
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.video_starter.set_sequence(list(reversed(await uow.video_starter.sequence())))
        await uow.commit()
        assert [v.url for v in await uow.video_starter.gifts()] == [STARTER[1]]
        assert await uow.video_starter.toggle_gift(10_000) is None


async def test_the_scenarios_video_in_play_is_a_marked_one(sessionmaker) -> None:
    await setup(sessionmaker)
    await mark(sessionmaker, STARTER[3])
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.users.touch(BUYER, None, "Player", None)
        game = await uow.games.game_by_kind("wheel")
        assert game is not None
        game.enabled = True
        for scenario in await uow.scenarios.scenarios():
            await set_enabled(uow, scenario.id, scenario.title == "Сценарий Б")
        await uow.commit()
        results = [
            await play(uow, BUYER, game.id, f"r{n}", NOW, seeded(n), tz=UTC) for n in range(4)
        ]
        last = results[-1]
        assert last.videos == 1 and last.order_id is not None
        order = await uow.session.get(Order, last.order_id)
        assert order is not None and order.content == STARTER[3]
        run = await uow.scenarios.run_of(BUYER)
        assert run is not None and run.finished_at is not None and run.video_link_id
