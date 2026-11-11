"""Every state of the card, in every language and at its worst, fits what Telegram takes: an answer
or a `chat_data` of 950 bytes, a request of 64 (spec, section 13 and test 13)."""

from itertools import count
from typing import Any

import pytest
from aiogram import Bot
from sqlalchemy import delete
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.invoices import Invoice
from shop_bot.db.models.video_widget import VideoWidgetCard
from shop_bot.db.models.videos import VideoLink
from shop_bot.repos.uow import Uow
from shop_bot.services.i18n import LANGS, using
from shop_bot.services.lifetime import expiry
from shop_bot.services.widgets.protocol import REQUEST_LIMIT, answer, parse
from shop_bot.services.widgets.state import build
from tests.handlers.harness import USER_ID
from tests.handlers.widget.helpers import give_code, settings

_messages = count(100)
CODE = "Z" * 32  # the longest code there is
LINK = "https://t.me/$" + "x" * 242  # the longest link the widget carries (256)


async def a_card(maker: async_sessionmaker, **fields: Any) -> VideoWidgetCard:
    async with maker() as session:
        uow = Uow(session)
        made = await uow.widgets.create(USER_ID, USER_ID, "ru", 1, 5)
        await uow.widgets.activate(made.id, next(_messages))
        await uow.commit()
        made = await uow.widgets.get(made.id) or made
        for key, value in fields.items():
            setattr(made, key, value)
        await uow.commit()
        return made


async def state_of(maker: async_sessionmaker, config: Settings, card: VideoWidgetCard, bot: Bot):
    async with maker() as session:
        return await build(Uow(session), config, bot, card)


async def worst_prices(maker: async_sessionmaker) -> None:
    await settings(
        maker, video_price_stars="1999999", video_options="5,10,50", video_max="50"
    )  # three presets, nine digits
    await give_code(maker, 99, CODE)


@pytest.mark.parametrize("lang", LANGS)
async def test_every_state_fits_in_every_language(
    sessionmaker: async_sessionmaker, config: Settings, stars_bot: Bot, lang: str
) -> None:
    await worst_prices(sessionmaker)
    async with sessionmaker() as session:  # 30 videos in stock: the stock is what limits
        await session.execute(delete(VideoLink).where(VideoLink.id > 30))
        await session.commit()
    chosen = await a_card(sessionmaker, count=50)
    states = {"lim": await state_of(sessionmaker, config, chosen, stars_bot)}
    ordinary = await a_card(sessionmaker, count=10)
    states["sel"] = await state_of(sessionmaker, config, ordinary, stars_bot)
    states["prep"] = await state_of(
        sessionmaker, config, await a_card(sessionmaker, op_status="accepted"), stars_bot
    )
    with using(lang):
        failed = await a_card(sessionmaker, op_status="failed")
        states["err"] = await state_of(sessionmaker, config, failed, stars_bot)
    states["old"] = await state_of(
        sessionmaker, config, await a_card(sessionmaker, status="closed"), stars_bot
    )
    async with sessionmaker() as session:
        invoice = Invoice(
            user_id=USER_ID, kind="video", item=50, method="stars", cents=1, stars=99_999_999,
            discount_pct=99, promo_code=CODE, pay_url=LINK, expires_at=expiry(60),
        )  # fmt: skip
        session.add(invoice)
        await session.commit()
        invoice_id = invoice.id
    paying = await a_card(sessionmaker, invoice_id=invoice_id)
    states["inv"] = await state_of(sessionmaker, config, paying, stars_bot)
    await settings(sessionmaker, stars_enabled="0")
    states["nopay"] = await state_of(sessionmaker, config, ordinary, stars_bot)
    async with sessionmaker() as session:
        await session.execute(delete(VideoLink))
        await session.commit()
    states["none"] = await state_of(sessionmaker, config, ordinary, stars_bot)
    assert set(states) == {"lim", "sel", "prep", "err", "old", "inv", "nopay", "none"}
    for name, state in states.items():
        text = answer(state)
        assert len(text.encode()) <= 950, f"{lang} {name}: {len(text.encode())} bytes"
        assert '"retry"' not in text, f"{lang} {name}: the answer had to be cut"
        assert state["s"] == name or name == "lim" and state["s"] == "lim"
    assert states["inv"]["u"] == LINK  # the full link of 256 characters travels with it


def test_the_longest_request_of_the_widget_fits_64_bytes() -> None:
    longest = "v1:c:999999999:999999:999999999:" + "z" * 12
    assert len(longest.encode()) <= REQUEST_LIMIT and parse(longest) is not None
    assert len(f"v1:c:999999:50:99999999:{'z' * 8}".encode()) <= REQUEST_LIMIT  # what it sends
