"""The answers to the message about linked accounts: «Это разные люди» and «Накрутка»."""

from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.shop import User
from shop_bot.handlers.admin.linked import FRAUD_OK
from shop_bot.repos.linked import DIFFERENT, FRAUD
from shop_bot.repos.uow import Uow
from shop_bot.services.games.linked import verdict_button
from tests.handlers.harness import ADMIN_ID, Chatter
from tests.journal_rows import journal

MEMBERS = [101, 102, 103]


async def _group(maker: async_sessionmaker, extra: tuple[int, ...] = ()) -> int:
    async with maker() as session:
        uow = Uow(session)
        for user_id in [*MEMBERS, *extra]:
            if await uow.users.get(user_id) is None:
                uow.add(User(id=user_id, username=f"u{user_id}"))
        await uow.flush()
        group_id = await uow.linked.add_group(("ip", "phone"), [*MEMBERS, *extra])
        await uow.commit()
        return group_id


async def _banned(maker: async_sessionmaker, ids: list[int]) -> list[bool]:
    async with maker() as session:
        users = [await session.get(User, i) for i in ids]
        return [bool(u and u.banned) for u in users]


async def test_fraud_blocks_the_listed_accounts_but_never_an_admin(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await admin.say("/admin")
    group_id = await _group(sessionmaker, extra=(ADMIN_ID,))
    await admin.press_data(verdict_button(group_id, FRAUD))
    assert "Заблокировать все эти аккаунты?" in admin.text()
    await admin.press("Нет")
    assert "Ждёт вашего решения" in admin.text()
    assert await _banned(sessionmaker, MEMBERS) == [False, False, False]
    await admin.press("⛔ Накрутка — заблокировать всех")
    await admin.press("Да, заблокировать")
    assert await _banned(sessionmaker, [*MEMBERS, ADMIN_ID]) == [True, True, True, False]
    assert "аккаунты заблокированы" in admin.text() and "@u101" in admin.text()
    assert not any("Накрутка" in b or "разные люди" in b for b in admin.buttons())
    assert await journal(sessionmaker) == [
        (ADMIN_ID, "ban", f"@u{i} (id {i})", "", "") for i in MEMBERS
    ]
    await admin.press("👤 @u101")
    assert "✅ Разблокировать" in admin.buttons()


async def test_different_people_stay_and_the_first_answer_stands(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await admin.say("/admin")
    group_id = await _group(sessionmaker)
    await admin.press_data(verdict_button(group_id, DIFFERENT))
    assert "это разные люди" in admin.text()
    for late in (FRAUD, FRAUD_OK):  # another admin, a moment later
        await admin.press_data(verdict_button(group_id, late))
    assert "это разные люди" in admin.text()
    assert await _banned(sessionmaker, MEMBERS) == [False, False, False]


async def test_a_player_cannot_press_it(client: Chatter, sessionmaker: async_sessionmaker) -> None:
    group_id = await _group(sessionmaker)
    await client.say("/start")
    await client.press_data(verdict_button(group_id, FRAUD_OK))
    assert await _banned(sessionmaker, MEMBERS) == [False, False, False]
