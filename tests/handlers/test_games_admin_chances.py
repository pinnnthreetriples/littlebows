"""The bot's game card and prize panel count a chance the way the players' wheel does: among the
prizes the archive can pay out, with the others marked."""

from datetime import datetime

from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.repos.uow import Uow
from shop_bot.services.games import view
from tests.handlers.harness import Chatter
from tests.video_stock import stock

STOCK = 2


async def _players_chances(maker: async_sessionmaker) -> dict[int, float]:
    async with maker() as session:
        state = await view.state(Uow(session), user_id=1, now=datetime.now())
    wheel = next(g for g in state["games"] if g["kind"] == "wheel")
    return {p["id"]: p["chance"] for p in wheel["tiers"][0]["prizes"]}


async def _prizes(maker: async_sessionmaker) -> list:
    async with maker() as session:
        games = Uow(session).games
        game = await games.game_by_kind("wheel")
        assert game is not None
        return await games.prizes((await games.main_tier()).id)


async def _stock(maker: async_sessionmaker) -> None:
    async with maker() as session:
        await stock(Uow(session), [f"https://mega.nz/{n}" for n in range(STOCK)])
        await session.commit()


async def test_the_card_shows_the_players_chances_and_marks_the_hidden_prizes(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _stock(sessionmaker)
    await admin.say("/admin")
    await admin.press("🍀 Зона удачи")
    await admin.press("✅ Колесо удачи")
    chances, buttons = await _players_chances(sessionmaker), admin.buttons()
    lines = [b for b in buttons if " · вес " in b]  # one per prize, in their order
    prizes = await _prizes(sessionmaker)
    assert len(lines) == len(prizes)
    for prize, line in zip(prizes, lines, strict=True):
        assert f" · вес {prize.weight} · " in line
        if prize.videos_count > STOCK:
            assert line.endswith("не выпадает: мало видео") and prize.id not in chances
        else:
            assert line.endswith(f"{chances[prize.id] * 100:.1f}%")
    assert "на которые хватает видео" in admin.text()


async def test_the_prize_panel_shows_the_players_chance_or_marks_it_hidden(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _stock(sessionmaker)
    chances = await _players_chances(sessionmaker)
    shown = next(p for p in await _prizes(sessionmaker) if p.videos_count == STOCK)
    hidden = next(p for p in await _prizes(sessionmaker) if p.videos_count > STOCK)
    await admin.say("/admin")
    await admin.press("🍀 Зона удачи")
    await admin.press("✅ Колесо удачи")
    await admin.press_data(admin.callback_for(next(b for b in admin.buttons() if "2 видео" in b)))
    assert f"{chances[shown.id] * 100:.1f}%" in admin.text()
    await admin.press("⬅️ К игре")
    await admin.press_data(
        admin.callback_for(next(b for b in admin.buttons() if f"{hidden.videos_count} видео" in b))
    )
    assert "не выпадает: мало видео" in admin.text()
