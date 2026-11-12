"""Who may ask the card what: every query gets exactly one answer, and a wrong one changes nothing
and tells nothing (spec, test 7)."""

import pytest
from aiogram import Bot
from sqlalchemy import update
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.shop import User
from shop_bot.db.models.video_widget import VideoWidgetCard
from shop_bot.services.widgets import actions
from tests.handlers.harness import USER_ID, Chatter
from tests.handlers.promo.helpers import OTHER_ID
from tests.handlers.widget.helpers import ask, card, invoices, open_card, settings, settle_tasks

CLOSED = {"v": 1, "code": "closed"}


def untouched(before: VideoWidgetCard, after: VideoWidgetCard) -> bool:
    keys = ("rev", "count", "status", "op_status", "op_nonce", "invoice_id")
    return all(getattr(before, key) == getattr(after, key) for key in keys)


async def test_a_card_of_another_buyer_is_unknown_to_the_asker(
    client: Chatter, bot: Bot, dp, sessionmaker: async_sessionmaker
) -> None:
    opened = await open_card(client, sessionmaker)
    stranger = await ask(
        dp,
        bot,
        f"v1:c:{opened.rev}:5:400:nonce001",
        message_id=opened.message_id or 0,
        user_id=OTHER_ID,
    )
    assert stranger == CLOSED  # no price, no state, no hint that the card exists
    assert await invoices(sessionmaker) == []
    assert untouched(opened, await card(sessionmaker))


async def test_a_query_that_names_the_card_through_another_chat_is_forbidden(
    client: Chatter, bot: Bot, dp, sessionmaker: async_sessionmaker
) -> None:
    opened = await open_card(client, sessionmaker)
    for extra in (
        {"chat_type": "group"},
        {"chat_id": OTHER_ID},
        {"chat_id": -100, "chat_type": "supergroup"},
    ):
        answer = await ask(
            dp, bot, f"v1:g:{opened.rev}", message_id=opened.message_id or 0, **extra
        )
        assert answer == {"v": 1, "code": "forbidden"}
    assert untouched(opened, await card(sessionmaker))


async def test_the_asker_is_the_sender_not_whoever_the_card_belongs_to(
    client: Chatter, bot: Bot, dp, sessionmaker: async_sessionmaker
) -> None:
    opened = await open_card(client, sessionmaker)
    async with sessionmaker() as session:  # a card whose row names somebody else
        await session.execute(update(VideoWidgetCard).values(user_id=OTHER_ID))
        await session.commit()
    answer = await ask(dp, bot, f"v1:g:{opened.rev}", message_id=opened.message_id or 0)
    assert answer == {"v": 1, "code": "forbidden"}


async def test_a_blocked_buyer_gets_a_refusal_and_changes_nothing(
    client: Chatter, bot: Bot, dp, sessionmaker: async_sessionmaker
) -> None:
    opened = await open_card(client, sessionmaker)
    async with sessionmaker() as session:
        await session.execute(update(User).where(User.id == USER_ID).values(banned=True))
        await session.commit()
    answer = await ask(
        dp, bot, f"v1:c:{opened.rev}:5:400:nonce001", message_id=opened.message_id or 0
    )
    assert answer == {"v": 1, "code": "forbidden"}
    assert await invoices(sessionmaker) == [] and untouched(opened, await card(sessionmaker))


async def test_an_unknown_version_and_a_wrong_type_are_answered_with_nothing_done(
    client: Chatter, bot: Bot, dp, sessionmaker: async_sessionmaker
) -> None:
    opened = await open_card(client, sessionmaker)
    for unknown in ("v2:g:1", "v1", ""):
        answer = await ask(dp, bot, unknown, message_id=opened.message_id or 0)
        assert answer == {"v": 1, "code": "unavailable"}
    signed = await ask(dp, bot, "v1:g:1", message_id=opened.message_id or 0, kind="sign_data")
    assert signed == {"v": 1, "code": "invalid"}
    assert untouched(opened, await card(sessionmaker))


@pytest.mark.parametrize(
    "data",
    [
        "v1:",
        "v1:x:1",
        "v1:g",
        "v1:s:1:5:6",
        "v1:s:-1:5",
        "v1:s:1:٥",  # a digit of another script
        "v1:c:1:5:400:UPPER",
        "v1:c:1:5:400:ab",
        "v1:f:1:5:" + "n" * 13,
        "v1:g:1\n",
        "v1:g:1 ",
        "v1:s:" + "9" * 40,
    ],
)
async def test_a_request_that_is_not_in_the_grammar_is_invalid_and_changes_nothing(
    client: Chatter, bot: Bot, dp, sessionmaker: async_sessionmaker, data: str
) -> None:
    opened = await open_card(client, sessionmaker)
    assert await ask(dp, bot, data, message_id=opened.message_id or 0) == {
        "v": 1,
        "code": "invalid",
    }
    assert untouched(opened, await card(sessionmaker))


async def test_a_closed_card_buys_nothing_but_still_answers(
    client: Chatter, bot: Bot, dp, sessionmaker: async_sessionmaker
) -> None:
    opened = await open_card(client, sessionmaker)
    async with sessionmaker() as session:
        await session.execute(update(VideoWidgetCard).values(status="closed"))
        await session.commit()
    for data in (
        f"v1:c:{opened.rev}:5:400:nonce001",
        f"v1:s:{opened.rev}:7",
        f"v1:f:{opened.rev}:5:nonce002",
    ):
        answer = await ask(dp, bot, data, message_id=opened.message_id or 0)
        assert (answer["code"], answer["s"]) == ("closed", "old")
    assert await invoices(sessionmaker) == []
    refreshed = await ask(dp, bot, f"v1:g:{opened.rev}", message_id=opened.message_id or 0)
    assert refreshed["s"] == "old"


async def test_switching_the_cards_off_stops_buying_but_keeps_a_live_invoice_alive(
    client: Chatter, bot: Bot, dp, sessionmaker: async_sessionmaker
) -> None:
    opened = await open_card(client, sessionmaker)
    await ask(dp, bot, f"v1:c:{opened.rev}:5:400:nonce001", message_id=opened.message_id or 0)
    await settle_tasks()
    await settings(sessionmaker, video_widgets_enabled="0")
    alive = await ask(dp, bot, f"v1:g:{opened.rev}", message_id=opened.message_id or 0)
    assert alive["s"] == "inv" and alive["u"]  # an open invoice can still be paid
    refused = await ask(
        dp, bot, f"v1:c:{alive['r']}:5:400:nonce002", message_id=opened.message_id or 0
    )
    assert refused["code"] == "closed"
    assert len(await invoices(sessionmaker)) == 1


async def test_a_card_of_another_language_is_closed(
    client: Chatter, bot: Bot, dp, sessionmaker: async_sessionmaker
) -> None:
    opened = await open_card(client, sessionmaker)
    async with sessionmaker() as session:
        await session.execute(update(User).where(User.id == USER_ID).values(lang="en"))
        await session.commit()
    answer = await ask(dp, bot, f"v1:g:{opened.rev}", message_id=opened.message_id or 0)
    assert answer["s"] == "old"
    assert (await card(sessionmaker, USER_ID, "closed")).status == "closed"


async def test_a_failing_handler_still_answers_the_query(
    client: Chatter, bot: Bot, dp, sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    opened = await open_card(client, sessionmaker)

    async def broken(*_args: object) -> str:
        raise RuntimeError("boom")

    monkeypatch.setattr("shop_bot.handlers.user.widget.handle", broken)
    answer = await ask(dp, bot, f"v1:g:{opened.rev}", message_id=opened.message_id or 0)
    assert answer == {"v": 1, "code": "unavailable"}
    assert actions._tasks == {}


async def test_an_unknown_message_is_closed_and_answered(
    client: Chatter, bot: Bot, dp, sessionmaker: async_sessionmaker
) -> None:
    await open_card(client, sessionmaker)
    answer = await ask(dp, bot, "v1:g:1", message_id=999_999)
    assert answer == CLOSED
