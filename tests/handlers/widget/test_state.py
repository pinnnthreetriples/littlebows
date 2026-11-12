"""What the card shows: the choice of videos, its limits and the discount (spec, tests 1 and 2)."""

import pytest
from aiogram import Bot
from sqlalchemy import delete
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.videos import VideoLink
from shop_bot.services.payables import take_off
from tests.handlers.harness import Chatter
from tests.handlers.widget.helpers import ask, card, give_code, open_card, settings

PRICE = 80  # Stars for one video, the shop's default


async def shown(client: Chatter, bot: Bot, dp, maker: async_sessionmaker) -> tuple[dict, int]:
    """The card is opened and refreshed once, as its widget does when it appears."""
    opened = await open_card(client, maker)
    state = await ask(dp, bot, f"v1:g:{opened.rev}", message_id=opened.message_id or 0)
    return state, opened.message_id or 0


async def test_the_card_opens_with_five_videos_and_the_shops_prices(
    client: Chatter, bot: Bot, dp, sessionmaker: async_sessionmaker
) -> None:
    state, _ = await shown(client, bot, dp, sessionmaker)
    assert (state["s"], state["n"], state["b"], state["t"]) == ("sel", 5, 5 * PRICE, 5 * PRICE)
    assert state["o"] == [[1, 1], [5, 1]]  # the counts of «video_options»
    assert (state["mn"], state["mx"]) == (1, 50)
    assert "d" not in state and "fr" not in state and "st" not in state


async def test_the_count_is_set_absolutely_and_the_total_follows(
    client: Chatter, bot: Bot, dp, sessionmaker: async_sessionmaker
) -> None:
    state, message_id = await shown(client, bot, dp, sessionmaker)
    state = await ask(dp, bot, f"v1:s:{state['r']}:12", message_id=message_id)
    assert (state["s"], state["n"], state["t"]) == ("sel", 12, 12 * PRICE)
    assert (await card(sessionmaker)).count == 12


@pytest.mark.parametrize("count", [0, 51, 999999])
async def test_a_count_the_shop_does_not_sell_is_refused_and_nothing_changes(
    client: Chatter, bot: Bot, dp, sessionmaker: async_sessionmaker, count: int
) -> None:
    state, message_id = await shown(client, bot, dp, sessionmaker)
    refused = await ask(dp, bot, f"v1:s:{state['r']}:{count}", message_id=message_id)
    assert refused["code"] == "invalid" and refused["n"] == 5
    assert (await card(sessionmaker)).count == 5


async def test_a_request_with_an_old_revision_gets_the_current_state_and_changes_nothing(
    client: Chatter, bot: Bot, dp, sessionmaker: async_sessionmaker
) -> None:
    state, message_id = await shown(client, bot, dp, sessionmaker)
    await ask(dp, bot, f"v1:s:{state['r']}:7", message_id=message_id)
    late = await ask(dp, bot, f"v1:s:{state['r']}:9", message_id=message_id)  # the old revision
    assert late["code"] == "stale" and late["n"] == 7
    assert (await card(sessionmaker)).count == 7


async def test_the_stock_limits_the_choice(
    client: Chatter, bot: Bot, dp, sessionmaker: async_sessionmaker
) -> None:
    await settings(sessionmaker, video_options="5,10")
    async with sessionmaker() as session:
        await session.execute(delete(VideoLink).where(VideoLink.id > 7))  # 7 videos are left
        await session.commit()
    state, message_id = await shown(client, bot, dp, sessionmaker)
    assert state["o"] == [[5, 1], [10, 0]]  # ten is not on offer any more
    assert (state["mx"], state["st"]) == (7, 7)
    state = await ask(dp, bot, f"v1:s:{state['r']}:7", message_id=message_id)
    assert (state["s"], state["n"], state["t"]) == ("sel", 7, 7 * PRICE)  # the border is allowed
    state = await ask(dp, bot, f"v1:s:{state['r']}:10", message_id=message_id)
    assert (state["s"], state["n"], state["st"]) == ("lim", 10, 7)  # a count that is gone: «lim»


async def test_an_empty_archive_shows_that_nothing_is_for_sale(
    client: Chatter, bot: Bot, dp, sessionmaker: async_sessionmaker
) -> None:
    opened = await open_card(client, sessionmaker)
    async with sessionmaker() as session:
        await session.execute(delete(VideoLink))
        await session.commit()
    state = await ask(dp, bot, f"v1:g:{opened.rev}", message_id=opened.message_id or 0)
    assert state["s"] == "none" and state["mx"] == 0


@pytest.mark.parametrize("percent", [0, 15, 99, 100])
async def test_the_discount_is_taken_off_like_everywhere_else(
    client: Chatter, bot: Bot, dp, sessionmaker: async_sessionmaker, percent: int
) -> None:
    opened = await open_card(client, sessionmaker)
    if percent:  # 0% is no code at all
        await give_code(sessionmaker, percent)
    state = await ask(dp, bot, f"v1:g:{opened.rev}", message_id=opened.message_id or 0)
    assert state["b"] == 5 * PRICE
    assert state["t"] == take_off(5 * PRICE, percent)
    assert state.get("d", 0) == percent
    assert state.get("pc") == ("SALE" if percent else None)
    assert state.get("fr", 0) == (1 if percent == 100 else 0)  # only a 100% code is «free»
    assert state["s"] == "sel"


async def test_stars_switched_off_blocks_the_purchase_but_not_a_free_order(
    client: Chatter, bot: Bot, dp, sessionmaker: async_sessionmaker
) -> None:
    opened = await open_card(client, sessionmaker)
    await settings(sessionmaker, stars_enabled="0")
    state = await ask(dp, bot, f"v1:g:{opened.rev}", message_id=opened.message_id or 0)
    assert state["s"] == "nopay"
    await give_code(sessionmaker, 100)
    state = await ask(dp, bot, f"v1:g:{opened.rev}", message_id=opened.message_id or 0)
    assert state["s"] == "sel" and state["fr"] == 1
