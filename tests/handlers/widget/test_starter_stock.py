"""The card quotes the buyer's ordered starter stock, just like the classic shop."""

from sqlalchemy import delete

from shop_bot.db.models.videos import VideoLink
from shop_bot.repos.uow import Uow
from tests.handlers.harness import USER_ID
from tests.handlers.widget.helpers import ask, card, invoices, open_card, settle_tasks
from tests.unit.starter_fakes import STARTER, buy, setup


async def starter_archive(maker, ordinary=0):
    async with maker() as session:
        await session.execute(delete(VideoLink))
        await session.commit()
    await setup(maker, ordinary=ordinary)


async def refresh(dp, bot, opened):
    return await ask(dp, bot, f"v1:g:{opened.rev}", message_id=opened.message_id)


async def test_newcomer_can_open_card_and_buy_from_starter_only_stock(
    client, bot, dp, sessionmaker
):
    await starter_archive(sessionmaker)
    opened = await open_card(client, sessionmaker)
    state = await refresh(dp, bot, opened)
    assert (state["s"], state["mx"], state["st"], state["n"]) == ("sel", 5, 5, 5)
    await ask(dp, bot, f"v1:c:{state['r']}:5:400:starter001", message_id=opened.message_id)
    await settle_tasks()
    (invoice,) = await invoices(sessionmaker)
    assert (invoice.item, invoice.stars, invoice.status) == (5, 400, "pending")


async def test_returning_buyer_card_uses_only_the_ordinary_archive(client, bot, dp, sessionmaker):
    await starter_archive(sessionmaker, ordinary=8)
    await buy(sessionmaker, user_id=USER_ID, count=5)
    opened = await open_card(client, sessionmaker)
    state = await refresh(dp, bot, opened)
    assert (state["s"], state["mx"], state["st"]) == ("sel", 8, 8)


async def test_missing_next_personal_slot_shows_none_and_creates_no_invoice(
    client, bot, dp, sessionmaker
):
    await starter_archive(sessionmaker, ordinary=8)
    await buy(sessionmaker, user_id=USER_ID)
    opened = await open_card(client, sessionmaker)
    before = await invoices(sessionmaker)
    async with sessionmaker() as session:
        uow = Uow(session)
        (await uow.video_starter.resolve([STARTER[1]]))[0].active = False
        await uow.commit()
    state = await refresh(dp, bot, opened)
    assert (state["s"], state["mx"], state["st"]) == ("none", 0, 0)
    refused = await ask(
        dp, bot, f"v1:c:{state['r']}:5:400:starter002", message_id=opened.message_id
    )
    assert (refused["code"], refused["s"]) == ("quote_changed", "none")
    assert [invoice.id for invoice in await invoices(sessionmaker)] == [i.id for i in before]


async def test_boundary_purchase_combines_remaining_starter_and_ordinary_stock(
    client, bot, dp, sessionmaker
):
    await starter_archive(sessionmaker, ordinary=2)
    await buy(sessionmaker, user_id=USER_ID, count=3)
    opened = await open_card(client, sessionmaker)
    state = await refresh(dp, bot, opened)
    assert (state["s"], state["mx"], state["st"]) == ("lim", 4, 4)
    state = await ask(dp, bot, f"v1:s:{state['r']}:4", message_id=opened.message_id)
    assert (state["s"], state["n"], state["t"]) == ("sel", 4, 320)
    over = await ask(dp, bot, f"v1:s:{state['r']}:5", message_id=opened.message_id)
    assert (over["s"], over["mx"]) == ("lim", 4)


async def test_new_card_navigation_uses_starter_only_stock(client, bot, dp, sessionmaker):
    await starter_archive(sessionmaker)
    opened = await open_card(client, sessionmaker)
    await ask(dp, bot, "v1:n", message_id=opened.message_id)
    replacement = await card(sessionmaker)
    assert replacement.id != opened.id
    state = await refresh(dp, bot, replacement)
    assert (state["s"], state["st"]) == ("sel", 5)
