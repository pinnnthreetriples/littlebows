"""The wheel of fortune played inside Discord: the same plays as the web app, shown as frames."""

import asyncio
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock

import discord
import pytest
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.discord_ui import handlers, wheel_frames
from shop_bot.discord_ui.ctx import Env
from shop_bot.discord_ui.reply import Notice, Spin
from shop_bot.keyboards.callbacks import SysCb
from shop_bot.repos.uow import Uow
from shop_bot.services import discord_video, throttle
from shop_bot.services.games import play as play_module
from shop_bot.services.render import Rendered
from tests.limits_off import limits_off
from tests.unit.discord_ui.archive_fakes import Recorder
from tests.unit.discord_ui.pay_fakes import BUYER, CONFIG, FakeSender, has_button, press, stock

WHEEL = ("sys", "wheel", 0)
GAMES = ("sys", "games", 0)


class First:
    """A random source that always draws the first prize that can win."""

    def randrange(self, total: int) -> int:
        return 0


async def open_wheel(
    maker: async_sessionmaker,
    prizes: tuple[tuple[int, int], ...] = ((1, 1),),
    tries: int = 0,
    videos: int = 3,
) -> None:
    """The wheel with exactly these (videos, weight) prizes, in this order, for the buyer."""
    await stock(maker, videos)
    async with maker() as session:
        uow = Uow(session)
        await limits_off(uow)
        game = await uow.games.game_by_kind("wheel")
        assert game is not None
        game.enabled = True
        tier = await uow.games.main_tier(game.id)
        for old in await uow.games.prizes(tier.id):
            await uow.games.delete_prize(old.id)
        for count, weight in prizes:
            await uow.games.add_prize(tier.id, count, weight)
        user = await uow.users.get(BUYER)
        assert user is not None
        user.game_tries = tries
        await uow.commit()


async def balance(maker: async_sessionmaker) -> int:
    async with maker() as session:
        user = await Uow(session).users.get(BUYER)
        assert user is not None
        return user.tries_balance


def spin_of(reply: object) -> Spin:
    assert isinstance(reply, Spin), reply
    return reply


async def test_the_games_screen_offers_the_wheel_when_it_can_pay_out(
    sessionmaker: async_sessionmaker,
) -> None:
    await open_wheel(sessionmaker)
    games = await press(sessionmaker, GAMES)
    assert has_button(games, "wheel") and has_button(games, "tries")
    assert any(s.url for row in games.rows for s in row)  # the web link stays


async def test_the_wheel_is_hidden_when_nothing_can_be_paid_out(
    sessionmaker: async_sessionmaker,
) -> None:
    await open_wheel(sessionmaker, videos=0)  # the archive is empty
    games = await press(sessionmaker, GAMES)
    assert isinstance(games, Rendered)
    assert not has_button(games, "wheel") and not has_button(games, "tries")
    refused = await press(sessionmaker, WHEEL)
    assert isinstance(refused, Notice)


async def test_the_wheel_is_hidden_when_the_game_is_off(sessionmaker: async_sessionmaker) -> None:
    await open_wheel(sessionmaker)
    async with sessionmaker() as session:
        uow = Uow(session)
        game = await uow.games.game_by_kind("wheel")
        assert game is not None
        game.enabled = False
        await uow.commit()
    assert not has_button(await press(sessionmaker, GAMES), "wheel")


async def test_a_free_try_spins_and_pays_the_prize(
    sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    await open_wheel(sessionmaker, prizes=((1, 1), (0, 1), (2, 1)))
    monkeypatch.setattr(play_module, "_RNG", First())
    spin = spin_of(await press(sessionmaker, WHEEL))
    assert len(spin.frames) == len(wheel_frames.LAPS)
    assert spin.order_id is not None and spin.user_id == BUYER
    assert "Выпало: " in spin.final.text and "Видео придут" in spin.final.text
    assert await balance(sessionmaker) == 0


async def test_the_pointer_slows_down_and_stops_on_the_won_sector(
    sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    await open_wheel(sessionmaker, prizes=((0, 1), (1, 1), (2, 1), (3, 1)))
    monkeypatch.setattr(play_module, "_RNG", First())
    spin = spin_of(await press(sessionmaker, WHEEL))
    # The first sector is «Пусто»: the stable order of the prizes is the order of the sectors.
    assert "👉 **Пусто**" in spin.frames[-1]
    assert "🏆 **Пусто**" in spin.final.text and "Пусто. В следующий раз" in spin.final.text
    assert spin.order_id is None


async def test_a_bought_try_is_spent_after_the_free_one(sessionmaker: async_sessionmaker) -> None:
    await open_wheel(sessionmaker, tries=2)
    spin_of(await press(sessionmaker, WHEEL))  # the free try of the day
    assert await balance(sessionmaker) == 2
    second = spin_of(await press(sessionmaker, WHEEL))  # a bought one
    assert await balance(sessionmaker) == 1
    assert has_button(second.final, "wheel") and has_button(second.final, "tries")
    last = spin_of(await press(sessionmaker, WHEEL))
    assert await balance(sessionmaker) == 0
    assert not has_button(last.final, "wheel") and has_button(last.final, "tries")
    assert has_button(last.final, "games")


async def test_without_a_try_it_says_so_and_offers_to_buy(
    sessionmaker: async_sessionmaker,
) -> None:
    await open_wheel(sessionmaker)
    spin_of(await press(sessionmaker, WHEEL))
    reply = await press(sessionmaker, WHEEL)
    assert isinstance(reply, Rendered) and "Попытки закончились" in reply.text
    assert has_button(reply, "tries") and has_button(reply, "games")
    assert not has_button(reply, "wheel")
    assert await balance(sessionmaker) == 0


async def test_a_double_click_spends_one_try(
    sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    await open_wheel(sessionmaker, tries=5)
    monkeypatch.setattr(throttle, "COOLDOWN_SECONDS", 3.0)
    first, second = await asyncio.gather(press(sessionmaker, WHEEL), press(sessionmaker, WHEEL))
    assert sorted(type(r).__name__ for r in (first, second)) == ["Notice", "Spin"]
    assert await balance(sessionmaker) == 5  # one play, and it used the free try


async def test_two_plays_at_once_cannot_spend_the_one_free_try_twice(
    sessionmaker: async_sessionmaker,
) -> None:
    await open_wheel(sessionmaker)
    replies = await asyncio.gather(press(sessionmaker, WHEEL), press(sessionmaker, WHEEL))
    assert sum(isinstance(r, Spin) for r in replies) == 1
    assert sum(isinstance(r, Rendered) and "Попытки закончились" in r.text for r in replies) == 1


def interaction(custom_id: str) -> SimpleNamespace:
    response = SimpleNamespace(
        send_message=AsyncMock(), edit_message=AsyncMock(), is_done=MagicMock(return_value=False)
    )
    return SimpleNamespace(
        user=SimpleNamespace(id=BUYER, name="ann", global_name="Ann"),
        locale="ru",
        guild_id=None,
        type=discord.InteractionType.component,
        data={"custom_id": custom_id},
        response=response,
        edit_original_response=AsyncMock(),
        followup=SimpleNamespace(send=AsyncMock()),
        message=SimpleNamespace(flags=SimpleNamespace(ephemeral=True)),
    )


async def test_the_message_is_edited_frame_by_frame_and_the_prize_reaches_the_dm(
    sessionmaker: async_sessionmaker, sender: FakeSender, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(wheel_frames, "PAUSE", 0.0)
    await open_wheel(sessionmaker)
    videos = Recorder()
    discord_video.set_sender(videos)
    click = interaction(SysCb(name="wheel", arg=0).pack())
    env = Env(sessionmaker, CONFIG)
    await handlers.handle_component(click, env)
    first = click.response.edit_message.call_args.kwargs
    assert first["embed"].description.startswith("**🎡 Колесо крутится")
    assert not first["view"].children  # no button can be pressed while it spins
    edits = click.edit_original_response.call_args_list
    assert len(edits) == len(wheel_frames.LAPS)  # the other frames and the result
    result = edits[-1].kwargs
    assert "Выпало" in result["content"] and result["embed"] is None
    assert [b.label for b in result["view"].children][:1] == ["Купить попытки"]
    assert [call[0] for call in videos.calls] == [BUYER]
    assert [user for user, _ in sender.sent] == [BUYER]


async def test_a_double_click_on_the_message_delivers_once(
    sessionmaker: async_sessionmaker, sender: FakeSender, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(wheel_frames, "PAUSE", 0.0)
    monkeypatch.setattr(throttle, "COOLDOWN_SECONDS", 3.0)
    await open_wheel(sessionmaker, tries=3)
    videos = Recorder()
    discord_video.set_sender(videos)
    env = Env(sessionmaker, CONFIG)
    clicks = [interaction(SysCb(name="wheel", arg=0).pack()) for _ in range(2)]
    await asyncio.gather(*(handlers.handle_component(c, env) for c in clicks))
    assert len(videos.calls) == 1 and len(sender.sent) == 1
    assert await balance(sessionmaker) == 3
    refused = [c for c in clicks if c.response.send_message.await_count]
    assert len(refused) == 1 and refused[0].response.send_message.call_args.kwargs["ephemeral"]


def test_the_pointer_moves_less_each_frame_and_ends_on_the_target() -> None:
    for count in (1, 3, 8, 12):
        for target in range(count):
            shown = wheel_frames.stops(count, target)
            assert shown[-1] == target and len(shown) == len(wheel_frames.LAPS)
    passed = [a - b for a, b in zip(wheel_frames.LAPS, wheel_frames.LAPS[1:], strict=False)]
    assert passed == sorted(passed, reverse=True) and all(step > 0 for step in passed)
