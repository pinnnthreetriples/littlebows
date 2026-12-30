"""The newbie's timed messages, row by row of the plan: who gets which, 5 minutes after what,
the discount only through `grant`, and nothing after a purchase."""

from datetime import timedelta

from aiogram import Bot
from sqlalchemy import select

from shop_bot.anon import anon_id
from shop_bot.config import Settings
from shop_bot.db.models.invoices import Invoice
from shop_bot.db.models.newbie_pings import NewbiePing
from shop_bot.db.models.scenarios import NewbieRun
from shop_bot.db.models.shop import PromoCode
from shop_bot.db.models.visits import SectionVisit
from shop_bot.repos.uow import Uow
from shop_bot.services.newbie_pings import REASON
from shop_bot.services.personal_discount import SCENARIO, active, grant
from tests.analytics_capture import SALT, Recorder
from tests.unit.pings_fakes import NEWBIE, T0, Clock, first_button, newbie, play, sent, texts, tick
from tests.unit.pings_fakes import bot as bot
from tests.unit.pings_fakes import clock as clock
from tests.unit.pings_fakes import config as config

DISCOUNT = "Аня, дарю тебе личную скидку 50% на одну покупку обычных видео. Она действует сутки."


async def _rows(uow: Uow) -> list[tuple[str, str]]:
    found = await uow.session.execute(select(NewbiePing.kind, NewbiePing.status))
    return sorted((kind, status) for kind, status in found.all())


async def _opened(uow: Uow, minutes: float) -> None:
    at = T0 + timedelta(minutes=minutes)
    uow.add(SectionVisit(user_id=NEWBIE, section="games", first_at=at))
    await uow.commit()


async def test_who_never_opened_the_luck_zone_gets_the_discount_5_minutes_after_start(
    uow: Uow, bot: Bot, config: Settings, clock: Clock
) -> None:
    await newbie(uow)
    clock.at(4.9)
    await tick(uow, bot, config)
    assert sent(bot) == []
    clock.at(5)
    await tick(uow, bot, config)
    assert texts(bot) == [DISCOUNT]
    button = first_button(bot, 0)
    assert button.text == "🎬 Купить видео −50%"
    given = await uow.discounts.of(NEWBIE)
    assert given is not None and given.reason == REASON and given.granted_at == clock.now
    mine = await active(uow, NEWBIE, clock.now)
    assert mine is not None and mine.ends_at == clock.now + timedelta(hours=24)
    clock.at(60)
    await tick(uow, bot, config)
    assert len(sent(bot)) == 1 and await _rows(uow) == [("no_luck", "done")]


async def test_who_opened_it_and_did_not_play_gets_the_free_try_then_the_discount(
    uow: Uow, bot: Bot, config: Settings, clock: Clock, analytics_events: Recorder
) -> None:
    await newbie(uow)
    await _opened(uow, 3)
    for minutes in (5, 7.9):
        clock.at(minutes)
        await tick(uow, bot, config)
    assert sent(bot) == []  # not «no_luck»: the zone was opened; the try is 5 min after it
    clock.at(8)
    await tick(uow, bot, config)
    assert texts(bot) == ["Аня, тебя ждёт бесплатная попытка 🎁"]
    play_button = first_button(bot, 0)
    assert (
        play_button.web_app is not None and play_button.web_app.url == f"{config.webapp_url}/next/"
    )
    clock.at(12.9)
    await tick(uow, bot, config)
    assert len(sent(bot)) == 1
    clock.at(13)
    await tick(uow, bot, config)
    assert texts(bot)[1:] == [DISCOUNT]
    assert await _rows(uow) == [("free_try", "done"), ("luck_discount", "done")]
    assert analytics_events.names() == ["ping_sent", "ping_sent"]
    assert [event["properties"] for event in analytics_events.events] == [
        {"source": "server", "kind": "free_try", "has_discount": False},
        {"source": "server", "kind": "luck_discount", "has_discount": True},
    ]
    assert all(e["distinct_id"] == anon_id(SALT, NEWBIE) for e in analytics_events.events)


async def test_who_played_gets_neither(uow: Uow, bot: Bot, config: Settings, clock: Clock) -> None:
    await newbie(uow)
    await _opened(uow, 1)
    await play(uow, T0 + timedelta(minutes=2))
    clock.at(60)
    await tick(uow, bot, config)
    assert sent(bot) == []


async def test_a_play_after_the_free_try_message_stops_the_discount(
    uow: Uow, bot: Bot, config: Settings, clock: Clock
) -> None:
    await newbie(uow)
    await _opened(uow, 0)
    clock.at(10)
    await tick(uow, bot, config)
    await play(uow, T0 + timedelta(minutes=15))
    clock.at(30)
    await tick(uow, bot, config)
    assert len(sent(bot)) == 1 and await uow.discounts.of(NEWBIE) is None


async def test_who_had_a_discount_gets_no_discount_message(
    uow: Uow, bot: Bot, config: Settings, clock: Clock, analytics_events: Recorder
) -> None:
    await newbie(uow)
    uow.add(PromoCode(code="NEWAAA", percent=50, owner_id=NEWBIE, max_uses=1))  # the old rule's
    await uow.commit()
    clock.at(10)
    await tick(uow, bot, config)
    assert sent(bot) == [] and await _rows(uow) == [("no_luck", "skipped")]
    assert not analytics_events.events
    assert await uow.discounts.of(NEWBIE) is None


async def _left_halfway(uow: Uow, minutes: float, tries: int) -> None:
    scenario = (await uow.scenarios.scenarios())[0]
    at = T0 + timedelta(minutes=minutes)
    user = await uow.users.get(NEWBIE)
    assert user is not None
    user.bonus_tries = tries
    uow.add(SectionVisit(user_id=NEWBIE, section="games", first_at=T0))
    uow.add(
        NewbieRun(user_id=NEWBIE, scenario_id=scenario.id, step=2, started_at=T0, last_play_at=at)
    )
    await play(uow, at)


async def test_a_scenario_left_with_tries_gets_one_reminder_5_minutes_after_the_last_spin(
    uow: Uow, bot: Bot, config: Settings, clock: Clock, analytics_events: Recorder
) -> None:
    await newbie(uow)
    await _left_halfway(uow, 5, tries=2)
    clock.at(9.9)
    await tick(uow, bot, config)
    assert sent(bot) == []
    clock.at(10)
    await tick(uow, bot, config)
    assert texts(bot) == ["Аня, у тебя осталась попытка 🎯"]
    clock.at(120)
    await tick(uow, bot, config)
    assert len(sent(bot)) == 1 and await uow.discounts.of(NEWBIE) is None  # no discount here
    [event] = analytics_events.events
    assert event["event"] == "ping_sent"
    assert event["properties"] == {"source": "server", "kind": "left_try", "has_discount": False}


async def test_no_tries_left_no_reminder(
    uow: Uow, bot: Bot, config: Settings, clock: Clock
) -> None:
    await newbie(uow)
    await _left_halfway(uow, 5, tries=0)
    clock.at(60)
    await tick(uow, bot, config)
    assert sent(bot) == []


async def test_the_discount_reminds_3_hours_before_it_burns(
    uow: Uow, bot: Bot, config: Settings, clock: Clock, analytics_events: Recorder
) -> None:
    await newbie(uow)
    await play(uow, T0)  # played: no other message on the way
    assert await grant(uow, NEWBIE, T0, SCENARIO)
    await uow.commit()
    clock.at(20 * 60 + 59)
    await tick(uow, bot, config)
    assert sent(bot) == []
    clock.at(21 * 60)
    await tick(uow, bot, config)
    assert texts(bot) == ["Аня, скидка 50% сгорит через 3 часа ⏳"]
    clock.at(23 * 60)
    await tick(uow, bot, config)
    assert len(sent(bot)) == 1
    [event] = analytics_events.events
    assert event["event"] == "ping_sent"
    assert event["properties"] == {"source": "server", "kind": "burns", "has_discount": True}


async def test_a_used_discount_is_not_reminded(
    uow: Uow, bot: Bot, config: Settings, clock: Clock
) -> None:
    await newbie(uow)
    await play(uow, T0)
    given = await grant(uow, NEWBIE, T0, SCENARIO)
    assert given is not None
    promo = await uow.session.get(PromoCode, given.promo_id)
    assert promo is not None
    promo.uses = 1
    await uow.commit()
    clock.at(22 * 60)
    await tick(uow, bot, config)
    assert sent(bot) == []


async def test_after_any_purchase_nothing_comes(
    uow: Uow, bot: Bot, config: Settings, clock: Clock
) -> None:
    await newbie(uow)
    await _left_halfway(uow, 5, tries=2)
    assert await grant(uow, NEWBIE, T0, SCENARIO)
    uow.add(
        Invoice(user_id=NEWBIE, kind="tries", method="stars", status="delivered", stars=125,
                cents=250, created_at=T0, paid_at=T0)
    )  # fmt: skip
    await uow.commit()
    for minutes in (10, 30, 21 * 60 + 1):
        clock.at(minutes)
        await tick(uow, bot, config)
    assert sent(bot) == [] and await _rows(uow) == []
