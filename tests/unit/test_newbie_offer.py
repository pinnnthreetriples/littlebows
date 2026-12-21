"""The newbie's offer: made once, by the play that ends a scenario with its video; the old
«Скидка новичкам» notification and the offer never give one person two discounts; the chat's
offer screen."""

from datetime import timedelta

from aiogram import Bot
from aiogram.methods import SendMessage, SendRichMessage
from sqlalchemy import select

from shop_bot.db.models.shop import PromoCode, User
from shop_bot.repos.uow import Uow
from shop_bot.services.games.play import PlayResult
from shop_bot.services.lifetime import utc_now
from shop_bot.services.newbie_offer import offer_screen, send_offer
from shop_bot.services.notices import delivery
from shop_bot.services.notices.delivery import deliver
from shop_bot.services.notices.rules import create, switch
from shop_bot.services.personal_discount import SCENARIO, grant
from tests.handlers.harness import RecordingSession
from tests.handlers.harness_calls import as_plain
from tests.unit.stars_fakes import CONFIG
from tests.unit.test_scenarios_play import USER, setup, spin
from tests.unit.test_scenarios_play import own_lock as own_lock  # the play's lock, per test


async def _play_scenario_a(uow: Uow) -> list[PlayResult]:
    return [await spin(uow, "wheel", f"r{n}", seed=n) for n in range(5)]


async def test_only_the_play_that_ends_the_scenario_makes_the_offer(uow: Uow) -> None:
    await setup(uow)
    results = await _play_scenario_a(uow)
    assert [r.offer for r in results] == [False, False, False, False, True]
    assert results[-1].videos == 1
    run = await uow.scenarios.run_of(USER)
    given = await uow.discounts.of(USER)
    assert run is not None and run.offer_at is not None and run.offer_at == run.finished_at
    assert given is not None and given.reason == SCENARIO and given.granted_at == run.offer_at


async def test_a_replay_of_the_last_play_makes_no_second_offer(uow: Uow) -> None:
    await setup(uow)
    await _play_scenario_a(uow)
    again = await spin(uow, "wheel", "r4", seed=4)
    assert again.replayed and not again.offer


async def test_who_had_a_notification_code_ends_the_scenario_without_an_offer(uow: Uow) -> None:
    await setup(uow)
    uow.add(PromoCode(code="NEWAAA", percent=50, scopes=["video"], owner_id=USER, max_uses=1))
    await uow.commit()
    results = await _play_scenario_a(uow)
    assert results[-1].videos == 1 and not results[-1].offer
    run = await uow.scenarios.run_of(USER)
    assert run is not None and run.finished_at is not None and run.offer_at is None
    assert await uow.discounts.of(USER) is None


async def _rule(uow: Uow):
    notice = await create(uow)
    switch(notice, utc_now() - timedelta(days=1))
    notice.audience, notice.since, notice.stop_on = "all", None, []
    await uow.commit()
    return notice


async def test_the_notification_with_a_code_skips_who_has_the_discount(uow: Uow) -> None:
    notice = await _rule(uow)
    for user_id in (1, 2):
        uow.add(User(id=user_id, first_name="u"))
    await uow.commit()
    assert await grant(uow, 1, utc_now(), SCENARIO)
    await uow.commit()
    later = utc_now() + timedelta(days=1)
    assert await uow.notices.due_users(notice, later, [], 10) == [2]
    notice.promo_value = 0  # a notification without a code reaches everyone as before
    assert await uow.notices.due_users(notice, later, [], 10) == [1, 2]


async def test_a_notification_already_picked_gives_no_code_to_a_fresh_discount(uow: Uow) -> None:
    notice = await _rule(uow)
    uow.add(User(id=1, first_name="u"))
    await uow.commit()
    assert await grant(uow, 1, utc_now(), SCENARIO)
    await uow.commit()
    bot = Bot(CONFIG.bot_token.get_secret_value(), session=RecordingSession())
    assert not await deliver(uow, bot, CONFIG, notice, 1)
    assert not any((await uow.notices.counts(notice.id)).values())  # no send row
    assert isinstance(bot.session, RecordingSession) and bot.session.calls == []


async def test_a_discount_given_while_the_code_is_made_voids_the_code(filedb, monkeypatch) -> None:
    """The race: the scenario's discount lands between the notification's check and its code."""
    async with filedb() as session:
        uow = Uow(session)
        notice = await _rule(uow)
        uow.add(User(id=1, first_name="u"))
        await uow.commit()
        real = delivery.issue_promo

        async def racing(*args, **kwargs):
            async with filedb() as other:
                assert await grant(Uow(other), 1, utc_now(), SCENARIO)
                await other.commit()
            return await real(*args, **kwargs)

        monkeypatch.setattr(delivery, "issue_promo", racing)
        bot = Bot(CONFIG.bot_token.get_secret_value(), session=RecordingSession())
        assert not await deliver(uow, bot, CONFIG, notice, 1)
        assert isinstance(bot.session, RecordingSession) and bot.session.calls == []
        mine = await uow.discounts.of(1)
        codes = await session.scalars(select(PromoCode).where(PromoCode.owner_id == 1))
        assert mine is not None
        assert sorted((c.id == mine.promo_id, c.active) for c in codes) == [
            (False, False),
            (True, True),
        ]


async def test_the_chat_offer_names_the_player_and_the_end(uow: Uow) -> None:
    uow.add(User(id=USER, first_name="Аня"))
    await uow.commit()
    now = utc_now().replace(hour=9, minute=30, second=0, microsecond=0)
    assert await grant(uow, USER, now, SCENARIO)
    await uow.commit()
    screen = await offer_screen(uow, USER, CONFIG.tz)
    ends = (now + timedelta(hours=24 + 3)).strftime("%d.%m %H:%M")  # UTC+3, Moscow
    assert screen.text.startswith("🎉 Аня, видео твоё! Сутки действует скидка 50%")
    assert screen.text.endswith(f"⏳ Скидка действует до {ends} по Москве")
    labels = [button.text for row in screen.rows for button in row]
    assert labels == ["🎬 Купить видео −50%", "🎟 5 попыток"]


async def test_the_offer_is_sent_to_the_chat_in_the_players_language(sessionmaker) -> None:
    async with sessionmaker() as session:
        uow = Uow(session)
        uow.add(User(id=USER, first_name="Ann", lang="en"))
        await uow.commit()
        assert await grant(uow, USER, utc_now(), SCENARIO)
        await uow.commit()
    bot = Bot(CONFIG.bot_token.get_secret_value(), session=RecordingSession())
    await send_offer(bot, sessionmaker, USER, CONFIG.tz)
    assert isinstance(bot.session, RecordingSession)
    (message,) = [c for c in bot.session.calls if isinstance(c, SendMessage | SendRichMessage)]
    assert message.chat_id == USER
    assert as_plain(message).text.startswith("🎉 Ann, the video is yours! For 24 hours")
