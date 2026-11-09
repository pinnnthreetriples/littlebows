import asyncio
from datetime import timedelta

from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.shop import User
from shop_bot.repos.uow import Uow
from shop_bot.services.lifetime import utc_now


async def test_answer_is_bound_to_user_and_deadline(uow: Uow) -> None:
    now = utc_now()
    uow.add(User(id=71))
    uow.add(User(id=72))
    await uow.flush()
    await uow.captcha.challenge(71, "37294", now)
    await uow.captcha.challenge(72, "91826", now)
    assert not await uow.captcha.answer(72, "37294", now)
    assert not await uow.captcha.answer(71, "37294", now + timedelta(minutes=5))
    assert not (await uow.users.get(71)).captcha_verified
    assert await uow.captcha.answer(71, "37294", now + timedelta(minutes=4))
    assert not await uow.captcha.answer(71, "37294", now)
    assert (await uow.users.get(71)).captcha_verified
    assert not (await uow.users.get(72)).captcha_verified


async def test_concurrent_guesses_cannot_reset_or_exceed_attempt_limit(
    filedb: async_sessionmaker,
) -> None:
    now = utc_now()
    async with filedb() as session:
        uow = Uow(session)
        uow.add(User(id=71))
        await uow.flush()
        await uow.captcha.challenge(71, "37294", now)
        await uow.commit()

    async def guess() -> bool:
        async with filedb() as session:
            uow = Uow(session)
            await uow.captcha.challenge(71, "91826", now)
            accepted = await uow.captcha.answer(71, "00000", now)
            await uow.commit()
            return accepted

    assert not any(await asyncio.gather(*(guess() for _ in range(10))))
    async with filedb() as session:
        uow = Uow(session)
        challenge = await uow.captcha.get(71)
        assert challenge is not None and challenge.attempts == 3
        assert challenge.code == "37294"
        assert not await uow.captcha.answer(71, "37294", now)
        assert not (await uow.users.get(71)).captcha_verified
        replacement = await uow.captcha.challenge(71, "91826", now + timedelta(minutes=5))
        assert replacement.code == "91826" and replacement.attempts == 0
