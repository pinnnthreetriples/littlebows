"""«🎰 Барабаны» are open to every admin to look at; only the main one changes anything, by an old
button or a typed answer either (services/main_only.py)."""

from typing import Any

import pytest
from aiogram import Bot
from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.content import Setting
from shop_bot.db.models.reels import ReelPrize
from shop_bot.handlers.admin.reels_common import reel_cb
from shop_bot.services import main_only
from shop_bot.services.games.reels.editor import FIELDS
from tests.handlers.harness import ADMIN_ID, TEST_TOKEN, Chatter, RecordingSession
from tests.handlers.test_main_only import _answer, _said

HELPER = 77
RULES = main_only.SECTIONS["reels"]
ANSWERS: list[tuple[dict[str, Any], str]] = [
    ({"kind": "reel_amount", "item_id": 2, "prize_kind": "stars"}, "6"),
    ({"kind": "reel_weight", "item_id": 2, "field": "weight"}, "6"),
    ({"kind": "reel_setting", "key": "reels_fund_pct"}, "6"),
    ({"kind": "reel_new_amount", "prize_kind": "stars"}, "6"),
    ({"kind": "reel_new_weight", "draft": {"kind": "empty"}}, "6"),
    (
        {
            "kind": "reel_new_paid",
            "draft": {"kind": "stars", "amount": 1, "symbol": "s1", "rows": 2, "weight": 0},
        },
        "0",
    ),
]


@pytest.fixture
def config() -> Settings:
    return Settings(bot_token=TEST_TOKEN, admin_ids=(ADMIN_ID, HELPER))


@pytest.fixture
async def helper(dp, bot: Bot) -> Chatter:
    assert isinstance(bot.session, RecordingSession)
    chatter = Chatter(dp, bot, bot.session, HELPER)
    await chatter.say("/admin")
    return chatter


async def _reels(maker: async_sessionmaker) -> tuple[list, dict]:
    async with maker() as session:
        prizes = await session.scalars(select(ReelPrize).order_by(ReelPrize.id))
        settings = {r.key: r.value for r in await session.scalars(select(Setting))}
        return [tuple(getattr(p, f) for f in FIELDS) for p in prizes], settings


@pytest.mark.parametrize("action", sorted(RULES))
async def test_an_old_button_is_refused(
    helper: Chatter, sessionmaker: async_sessionmaker, action: str
) -> None:
    before = await _reels(sessionmaker)
    await helper.press_data(reel_cb(action, 2, "s8"))
    assert helper.alerts()[-1] == main_only.REELS
    assert await _reels(sessionmaker) == before


@pytest.mark.parametrize(("payload", "text"), ANSWERS)
async def test_an_answer_to_an_old_question_is_refused(
    helper: Chatter, sessionmaker: async_sessionmaker, payload: dict, text: str
) -> None:
    before = await _reels(sessionmaker)
    state = await _answer(helper, payload, text)
    assert _said(helper) == main_only.REELS
    assert await _reels(sessionmaker) == before and await state.get_state() is None


async def test_every_typed_answer_of_the_reels_is_checked_here() -> None:
    kinds = {kind for kind, why in main_only.INPUTS.items() if why == main_only.REELS}
    assert kinds == {payload["kind"] for payload, _ in ANSWERS}


async def test_another_admin_reads_and_the_main_one_changes(helper: Chatter, dp, bot: Bot) -> None:
    await helper.press_data(reel_cb("list"))
    shown = helper.buttons()
    assert "🐴 Лошадь ×3 → 5 ⭐ · 13% / куп. 13%" in shown and "📊 Статистика" in shown
    assert not [b for b in shown if b[0] in "✅⛔➕⚙🏦🎟"]
    await helper.press("🐴 Лошадь ×3")
    assert "Купленные попытки: вес 13000" in helper.text() and len(helper.buttons()) == 2
    await helper.press("⬅️ К барабанам")
    await helper.press("📊 Статистика")
    assert "Барабаны за 7 дней" in helper.text() and "главный" not in "".join(helper.alerts())
    assert isinstance(bot.session, RecordingSession)
    main = Chatter(dp, bot, bot.session, ADMIN_ID)
    await main.say("/admin")
    await main.press_data(reel_cb("list"))
    assert {"✅ Включить", "⚙️ Шестерёнки: включены", "➕ Приз"} <= set(main.buttons())
    await main.press("⚙️ Шестерёнки: включены")
    assert "⚙️ Шестерёнки: выключены" in main.buttons()
