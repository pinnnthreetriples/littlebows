from shop_bot.repos.uow import Uow
from shop_bot.services.fulfil import deliver
from shop_bot.services.user_admin import give_videos
from tests.unit.starter_fakes import BUYER, paid
from tests.unit.starter_game_fakes import award, game


async def purchased(maker, count):
    invoice_id = await paid(maker, count=count)
    async with maker() as session:
        invoice = await deliver(Uow(session), invoice_id)
        return invoice_id, invoice.order_id


async def external(maker, source):
    if source == "purchase":
        invoice_id, order_id = await purchased(maker, 1)
    elif source == "game":
        game_id, _, _ = await game(maker)
        result, _ = await award(maker, game_id, "external-prize")
        invoice_id, order_id = None, result.order_id
    else:
        async with maker() as session:
            uow = Uow(session)
            order = await give_videos(uow, BUYER, 1)
            invoice_id, order_id = None, order.id
            await uow.commit()
    async with maker() as session:
        order = await Uow(session).orders.get(order_id)
        return invoice_id, order_id, order.content
