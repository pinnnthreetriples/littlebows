from aiogram.methods import EditMessageText, SendMessage, SendRichMessage
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.invoices import Invoice
from shop_bot.db.models.shop import PromoCode, PromoUse
from shop_bot.repos.uow import Uow
from tests.handlers.harness import USER_ID, Chatter
from tests.handlers.harness_calls import as_plain
from tests.video_stock import stock

LINKS = [f"https://mega.nz/file/v{n}#key" for n in range(1, 4)]
STARS, CRYPTO = "⭐ Оплатить звёздами", "💲 Оплатить CryptoBot"
ENTER, REMOVE, FREE = "🏷 Ввести промокод", "✖️ Убрать промокод", "🎁 Получить бесплатно"
OTHER_ID = USER_ID + 1


async def make_code(maker: async_sessionmaker, code: str = "SALE", **changes: object) -> int:
    """A promo code made straight in the database: 25% off videos, switched on."""
    values: dict[str, object] = {
        "code": code,
        "percent": 25,
        "scopes": ["video"],
        "active": True,
        "uses": 0,
        "max_uses": None,
        "per_user": None,
    }
    async with maker() as session:
        promo = PromoCode(**(values | changes))
        session.add(promo)
        await session.commit()
        return promo.id


async def stored(maker: async_sessionmaker, code: str = "SALE") -> PromoCode:
    async with maker() as session:
        found = await session.scalar(select(PromoCode).where(PromoCode.code == code))
        assert found is not None, f"промокода {code} нет в базе"
        return found


def notes(chatter: Chatter) -> list[str]:
    """The notes the bot sent under the screen (wrong input, refusals), oldest first."""
    return [c.text or "" for c in chatter.session.calls if isinstance(c, SendMessage)]


def struck(chatter: Chatter) -> list[str]:
    """The pieces of the latest screen's text that are struck out."""
    calls = [
        c
        for c in chatter.session.calls
        if isinstance(c, SendMessage | SendRichMessage | EditMessageText)
    ]
    last = as_plain(calls[-1])
    data = (last.text or "").encode("utf-16-le")
    return [
        data[e.offset * 2 : (e.offset + e.length) * 2].decode("utf-16-le")
        for e in last.entities or []
        if e.type == "strikethrough"
    ]


async def archive(maker: async_sessionmaker, count: int = 3) -> None:
    """The requested stock and both test buyers known to the bot."""
    async with maker() as session:
        uow = Uow(session)
        await stock(uow, [f"https://mega.nz/file/v{n}#key" for n in range(1, count + 1)])
        for user_id in (USER_ID, OTHER_ID):
            await uow.users.touch(user_id, "tester", "Тест", None)
        await uow.commit()


async def open_payment(client: Chatter, count: str = "1 видео") -> None:
    await client.say("/start")
    await client.open_videos()
    await client.press(count)


async def apply_code(client: Chatter, code: str) -> None:
    await client.press(ENTER)
    assert client.text() == "🏷 Отправь промокод сообщением."
    await client.say(code)


async def uses(maker: async_sessionmaker) -> int:
    async with maker() as session:
        return int(await session.scalar(select(func.count()).select_from(PromoUse)) or 0)


async def invoices(maker: async_sessionmaker) -> list[Invoice]:
    async with maker() as session:
        return list((await session.scalars(select(Invoice).order_by(Invoice.id))).all())
