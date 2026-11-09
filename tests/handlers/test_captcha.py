from datetime import timedelta

import pytest
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.main import build_dispatcher
from shop_bot.repos.uow import Uow
from shop_bot.services.lifetime import utc_now
from tests.handlers.harness import USER_ID, Chatter

CODE = "37294"


def _pictures(client: Chatter) -> list:
    return [
        call
        for call in client.session.calls
        if getattr(getattr(call, "photo", None), "filename", None) == "captcha.png"
    ]


@pytest.fixture
def newcomer(client: Chatter) -> Chatter:
    client.auto_captcha = False
    return client


async def test_new_user_must_solve_before_language_or_menu(
    newcomer: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await newcomer.say("/start campaign-1")
    assert len(_pictures(newcomer)) == 1
    assert newcomer.menu() == [] and "🇷🇺 Русский" not in newcomer.buttons()
    picture = _pictures(newcomer)[0]
    assert picture.photo.filename == "captcha.png" and CODE not in picture.caption
    assert picture.photo.data.startswith(b"\x89PNG")
    async with sessionmaker() as session:
        record = await Uow(session).users.get(USER_ID)
        assert record is not None and not record.captcha_verified
        assert record.source == "campaign-1"
    await newcomer.say(CODE)
    assert "🎬 Купить видео" in newcomer.menu()[0]
    async with sessionmaker() as session:
        assert (await Uow(session).users.get(USER_ID)).captcha_verified
        assert await Uow(session).captcha.get(USER_ID) is None


async def test_wrong_answer_and_forged_callbacks_do_not_unlock(
    newcomer: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await newcomer.say("/start")
    await newcomer.say("00000")
    await newcomer.press_data("n:main")
    await newcomer.press_data("lg:ru")
    await newcomer.press_data("s:pay_free:1000000000001")
    assert newcomer.menu() == []
    assert "Сначала пройдите проверку" in newcomer.alerts()[-1]
    async with sessionmaker() as session:
        assert not (await Uow(session).users.get(USER_ID)).captcha_verified
        assert (await Uow(session).captcha.get(USER_ID)).attempts == 1


async def test_three_wrong_answers_lock_even_the_right_code_and_start(
    newcomer: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await newcomer.say("/start")
    for _ in range(3):
        await newcomer.say("00000")
    assert "Попытки закончились" in newcomer.text()
    await newcomer.say("/start")
    await newcomer.say(CODE)
    async with sessionmaker() as session:
        uow = Uow(session)
        assert not (await uow.users.get(USER_ID)).captcha_verified
        challenge = await uow.captcha.get(USER_ID)
        assert challenge is not None and challenge.attempts == 3
    assert len(_pictures(newcomer)) == 1


async def test_expired_code_is_replaced_without_unlocking(
    newcomer: Chatter, sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    now = utc_now()
    monkeypatch.setattr("shop_bot.middlewares.captcha.utc_now", lambda: now)
    await newcomer.say("/start")
    monkeypatch.setattr("shop_bot.services.captcha.new_code", lambda: "91826")
    now += timedelta(minutes=6)
    await newcomer.say(CODE)
    async with sessionmaker() as session:
        uow = Uow(session)
        assert not (await uow.users.get(USER_ID)).captcha_verified
        assert (await uow.captcha.get(USER_ID)).code == "91826"
    await newcomer.say("91826")
    assert "🎬 Купить видео" in newcomer.menu()[0]


async def test_restart_preserves_challenge_then_verification(
    newcomer: Chatter, sessionmaker: async_sessionmaker, config, bot
) -> None:
    await newcomer.say("/start")
    await newcomer.say("00000")
    dp = build_dispatcher(config, sessionmaker)
    restarted = Chatter(dp, bot, newcomer.session, USER_ID)
    restarted.auto_captcha = False
    await restarted.say(CODE)
    assert "🎬 Купить видео" in restarted.menu()[0]
    before = len(_pictures(restarted))
    another = Chatter(build_dispatcher(config, sessionmaker), bot, newcomer.session, USER_ID)
    another.auto_captcha = False
    await another.say("/start")
    assert len(_pictures(another)) == before
    assert "🎬 Купить видео" in another.menu()[0]


async def test_existing_verified_user_is_not_challenged(
    newcomer: Chatter, sessionmaker: async_sessionmaker
) -> None:
    async with sessionmaker() as session:
        user, _ = await Uow(session).users.touch(USER_ID, None, "Тест", None)
        user.captcha_verified = True
        await session.commit()
    await newcomer.say("/start")
    assert not _pictures(newcomer)
    assert "🎬 Купить видео" in newcomer.menu()[0]
