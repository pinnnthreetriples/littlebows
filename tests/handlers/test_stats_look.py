"""The pictures of the statistics beyond the summary: «📈 Воронка» goes with its picture, the
admin's choice of text only is remembered across screens and visits, a text too long for a photo
gives way to the head of the screen, and the bars by day are the rows of the counters."""

from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.handlers.admin import stats_picture
from shop_bot.handlers.admin.stats import ALL_TIME
from shop_bot.repos.span import Span
from shop_bot.repos.uow import Uow
from shop_bot.services.cards.model import Card
from tests.handlers.harness import Chatter
from tests.handlers.stats_data import add_invoice, add_user

SCREEN_CALLS = {"SendPhoto", "EditMessageMedia", "SendMessage", "EditMessageText"}
PHOTO = {"SendPhoto", "EditMessageMedia"}


def _last(admin: Chatter) -> str:
    return [type(c).__name__ for c in admin.session.calls if type(c).__name__ in SCREEN_CALLS][-1]


def _caption(admin: Chatter) -> Any:
    call = [c for c in admin.session.calls if type(c).__name__ in PHOTO][-1]
    return call.caption if hasattr(call, "caption") else call.media.caption


async def _funnel(admin: Chatter) -> None:
    await admin.say("/admin")
    await admin.press("📊 Статистика")
    await admin.press("📈 Воронка")


async def test_the_funnel_goes_with_its_picture(admin: Chatter, drawn: list[Card]) -> None:
    await _funnel(admin)
    assert _last(admin) in PHOTO
    assert drawn[-1].badge == "ВОРОНКА" and drawn[-1].heading == "Сегодня"
    assert _caption(admin).startswith("📈 Воронка Telegram 📅 Сегодня")
    await admin.press("7 дней")
    assert drawn[-1].heading == "7 дней" and len(drawn[-1].ranks) == 3


async def test_text_only_is_remembered_for_every_screen(admin: Chatter, drawn: list[Card]) -> None:
    await _funnel(admin)
    await admin.press("📄 Текстом")
    assert _last(admin) == "SendMessage" and "🖼 Картинкой" in admin.buttons()
    assert admin.text().startswith("📈 Воронка")  # the same screen, now as text
    await admin.say("/admin")
    await admin.press("📊 Статистика")
    assert _last(admin) == "EditMessageText" and "🖼 Картинкой" in admin.buttons()
    count = len(drawn)
    await admin.press("🖼 Картинкой")
    assert _last(admin) == "SendPhoto"
    assert len(drawn) == count  # the same numbers as before: the picture is not drawn again
    await admin.press("📈 Воронка")
    assert _last(admin) in PHOTO


async def test_a_long_funnel_text_gives_way_to_its_head(
    admin: Chatter, drawn: list[Card], monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(stats_picture, "CAPTION_LIMIT", 300)
    await _funnel(admin)
    assert _last(admin) in PHOTO
    caption = _caption(admin)
    assert caption.startswith("📈 Воронка") and "👥 Пришли 0" in caption
    assert "Куда зашли" not in caption  # the steps are on the picture and the buttons


async def test_a_broken_picture_leaves_the_whole_text(
    admin: Chatter, monkeypatch: pytest.MonkeyPatch
) -> None:
    def broken(_card: Card) -> bytes:
        raise ValueError("too tall")

    monkeypatch.setattr(stats_picture, "CAPTION_LIMIT", 300)
    monkeypatch.setattr(stats_picture, "render", broken)
    await _funnel(admin)
    assert _last(admin) == "EditMessageText"
    assert "Куда зашли" in admin.text()


async def test_the_bars_are_the_rows_of_the_counters(sessionmaker: async_sessionmaker) -> None:
    now = datetime.now(UTC).replace(tzinfo=None)
    async with sessionmaker() as s:
        add_user(s, 11, "a", created_at=now - timedelta(days=2))
        add_user(s, 12, "b", created_at=now - timedelta(days=40))
        await add_invoice(s, 11, now - timedelta(days=1), stars=40)
        await add_invoice(s, 11, now - timedelta(days=1), stars=25, kind="game_tries")
        await add_invoice(s, 12, now, stars=99, status="expired")  # not paid
        await add_invoice(s, 12, now, method="cryptobot", cents=300)  # no Stars
        await s.commit()
        uow, week = Uow(s), Span(now - timedelta(days=7), None)
        for span in (week, ALL_TIME):
            joined = await uow.daily.joined(span)
            assert len(joined) == await uow.stats.users_in(span)
            stars = sum(amount for _, amount in await uow.daily.paid_stars(span))
            assert stars == sum(m.stars for m in (await uow.stats.revenue(span)).values())
        assert [n for _, n in await uow.daily.paid_stars(week, "game_tries")] == [25]


async def test_the_scenarios_go_with_their_picture(admin: Chatter, drawn: list[Card]) -> None:
    await admin.say("/admin")
    await admin.press("📊 Статистика")
    await admin.press("🎬 Сценарии")
    assert _last(admin) in PHOTO
    assert drawn[-1].badge == "СЦЕНАРИИ"
    assert _caption(admin).startswith("🎬 Сценарии новичков 📅 Сегодня")
    assert ["🔄 Обновить", "📄 Текстом"] in [
        [b.text for b in row] for row in admin.markup().inline_keyboard
    ]
