"""What a player is offered once a game gave a discount: the chat's screen with a button per count
and the line that sells more than one video, and the same deal for the Mini App."""

import asyncio
from datetime import UTC, timedelta

import pytest
from aiogram import Bot

from shop_bot.keyboards.callbacks import SysCb
from shop_bot.repos.uow import Uow
from shop_bot.services import personal_discount
from shop_bot.services.game_discount_offer import (
    deal_of,
    discount_screen,
    offer_json,
    send_discount,
)
from shop_bot.services.games import play as play_module
from shop_bot.services.games.play import play
from shop_bot.services.lifetime import utc_now
from shop_bot.services.payables import price_of, take_off
from shop_bot.services.personal_discount import SCENARIO
from shop_bot.services.videos import CONFIRM, quote
from tests.handlers.harness import RecordingSession
from tests.stored_setting import stored
from tests.unit.stars_fakes import CONFIG, sent
from tests.unit.test_games_play import USER, _rng, _setup

TIP = "💡 Скидка одна на всю покупку. На 1 видео она сэкономит 15⭐, на 5 видео — уже 75⭐. Бери от 5!"


@pytest.fixture(autouse=True)
def own_lock(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(play_module, "buy_lock", asyncio.Lock())


async def _shop(uow: Uow, minimum: int = 1) -> None:
    """The shop as the owner has it: 60 ⭐ / $1 a video, the buttons 10, 15 and 25."""
    for key, value in (
        ("video_price_stars", "60"),
        ("video_price_cents", "100"),
        ("video_options", "10,15,25"),
        ("video_min", str(minimum)),
        ("video_max", "50"),
    ):
        await uow.settings.set(key, value)


async def _won(uow: Uow, percent: int = 25, now=None, minimum: int = 1) -> int:
    """The player (Аня) has just won `percent` off; returns the play's id."""
    game_id, tier_id = await _setup(uow, prizes=((2, 1),))
    await _shop(uow, minimum)
    user = await uow.users.get(USER)
    assert user is not None
    user.first_name = "Аня"
    prize = await uow.games.add_prize(tier_id, 0, 1_000_000, discount_pct=percent)
    prize.coupon = True
    await uow.commit()
    res = await play(uow, USER, game_id, "d1", now or utc_now(), _rng(), tz=UTC)
    assert res.discount == percent
    return res.play_id


def _labels(screen) -> list[list[str]]:
    return [[button.text for button in row] for row in screen.rows]


async def test_the_counts_start_with_five_and_show_what_is_saved(uow: Uow) -> None:
    await _won(uow)
    deal = await deal_of(uow, 25)
    assert [(o.count, o.price, o.was, o.hot) for o in deal.options] == [
        (5, "225⭐", "300⭐", True),
        (10, "450⭐", "600⭐", False),
        (15, "675⭐", "900⭐", False),
        (25, "1125⭐", "1500⭐", False),
    ]
    assert deal.tip == {"one": "15⭐", "many": "75⭐", "count": "5"}


async def test_the_chat_screen_names_the_player_sells_five_and_buys_in_a_tap(uow: Uow) -> None:
    now = utc_now().replace(hour=9, minute=30, second=0, microsecond=0)
    await _won(uow, now=now)
    screen = await discount_screen(uow, USER, CONFIG.tz)
    ends = (now + timedelta(hours=24 + 3)).strftime("%d.%m %H:%M")  # UTC+3, Moscow
    assert screen.text.startswith(
        "🎉 Аня, тебе выпала скидка 25%!\n\n"
        "Действует 24 часа на любое количество обычных видео.\n\n" + TIP
    )
    assert screen.text.endswith(f"⏳ Скидка действует до {ends} по Москве")
    assert _labels(screen) == [
        ["🔥 5 видео — 225⭐ вместо 300⭐"],
        ["10 видео — 450⭐", "15 видео — 675⭐"],
        ["25 видео — 1125⭐"],
        ["✍️ Своё количество"],
    ]
    hot = screen.rows[0][0]
    assert hot.callback == SysCb(name=CONFIRM, arg=5).pack() and hot.style == "success"
    assert [b.style for row in screen.rows[:-1] for b in row] == ["success"] * 4
    assert screen.rows[-1][0].style == "primary"


async def test_without_five_to_buy_the_line_about_five_is_left_out(uow: Uow) -> None:
    await _won(uow, minimum=10)
    deal = await deal_of(uow, 25)
    assert [o.count for o in deal.options] == [10, 15, 25] and not any(o.hot for o in deal.options)
    screen = await discount_screen(uow, USER, CONFIG.tz)
    assert "💡" not in screen.text and "{" not in screen.text
    assert "Действует 24 часа на любое количество обычных видео." in screen.text
    assert _labels(screen)[0] == ["10 видео — 450⭐", "15 видео — 675⭐"]


async def test_a_bigger_discount_already_his_is_said_and_priced(uow: Uow) -> None:
    now = utc_now()
    play_id = await _won(uow, now=now)
    assert await personal_discount.grant(uow, USER, now, SCENARIO) is not None
    await uow.commit()
    found = await uow.discounts.won_of_play(play_id)
    assert found is not None and found[1].expires_at is not None
    mine = personal_discount.Active(25, found[1].code, found[1].expires_at, won=True)
    screen = await discount_screen(uow, USER, CONFIG.tz, mine)
    assert screen.text.startswith(
        "🎉 Аня, тебе выпала скидка 25%!\n"
        "У тебя уже есть скидка 50% — она больше, цены ниже посчитаны с ней."
    )
    assert _labels(screen)[0] == ["🔥 5 видео — 150⭐ вместо 300⭐"]
    assert "она сэкономит 30⭐, на 5 видео — уже 150⭐" in screen.text


async def test_the_owner_previews_the_screen_without_a_discount(uow: Uow) -> None:
    await _setup(uow)
    await _shop(uow)
    await uow.commit()
    screen = await discount_screen(uow, USER, CONFIG.tz, admin=True)
    assert "скидка 25%!" in screen.text and "Скидка действует до" not in screen.text
    assert ["🔥 5 видео — 225⭐ вместо 300⭐"] in _labels(screen)


async def test_the_screen_is_sent_once_the_prize_is_shown(sessionmaker, uow: Uow) -> None:
    play_id = await _won(uow)
    bot = Bot(CONFIG.bot_token.get_secret_value(), session=RecordingSession())
    await send_discount(bot, sessionmaker, USER, play_id, CONFIG.tz)
    await send_discount(bot, sessionmaker, USER, play_id + 100, CONFIG.tz)  # no such play: nothing
    [text] = sent(bot, USER)
    assert text.startswith("🎉 Аня, тебе выпала скидка 25%!") and TIP in text
    assert isinstance(bot.session, RecordingSession)
    [call] = bot.session.calls
    assert type(call).__name__ == "SendRichMessage"
    assert call.rich_message.html.startswith(
        "<h3>🎉 <b><i>Аня</i></b>, тебе выпала скидка 25%!</h3>"
    )
    await bot.session.close()


async def test_the_mini_app_gets_the_counts_with_links_to_their_payment(uow: Uow) -> None:
    now = utc_now()
    await _won(uow, now=now)
    offer = await offer_json(uow, USER, now, "shop_test_bot")
    assert offer is not None and (offer["percent"], offer["won"]) == (25, True)
    assert 86000 < offer["left"] <= 86400
    assert offer["options"][0] == {
        "count": 5,
        "price": "225⭐",
        "was": "300⭐",
        "hot": True,
        "url": "https://t.me/shop_test_bot?start=videos_5",
    }
    assert [o["url"][-9:] for o in offer["options"][1:]] == ["videos_10", "videos_15", "videos_25"]
    assert offer["tip"] == {"one": "15⭐", "many": "75⭐", "count": "5"}
    assert offer["videos_url"] == "https://t.me/shop_test_bot?start=videos"
    nameless = await offer_json(uow, USER, now, "")  # no bot to open: nothing to tap
    assert nameless is not None and (nameless["options"], nameless["videos_url"]) == ([], "")
    assert await offer_json(uow, USER, now + timedelta(hours=24), "shop_test_bot") is None


async def test_the_newbies_bigger_offer_stays_the_mini_apps_offer(uow: Uow) -> None:
    now = utc_now()
    await _won(uow, now=now)
    assert await personal_discount.grant(uow, USER, now, SCENARIO) is not None
    await uow.commit()
    offer = await offer_json(uow, USER, now, "shop_test_bot")
    assert offer is not None and offer["percent"] == 50 and "won" not in offer
    # the price of a video, not of a try: the window's 3 videos cost what their payment screen asks
    assert offer["video_stars"] == 60
    asked = await price_of(uow, USER, await quote(uow, 3))
    assert (asked.stars, asked.discount.percent) == (90, 50)
    assert take_off(3 * offer["video_stars"], offer["percent"]) == asked.stars
    await stored(uow, "video_price_stars", "0")  # Stars do not pay: the page shows no price
    unpaid = await offer_json(uow, USER, now, "shop_test_bot")
    assert unpaid is not None and unpaid["video_stars"] == 0


async def test_of_equal_discounts_the_newbies_that_ends_first_is_the_offer(uow: Uow) -> None:
    now = utc_now()
    await _won(uow, percent=50, now=now)
    assert await personal_discount.grant(uow, USER, now - timedelta(hours=1), SCENARIO) is not None
    await uow.commit()
    offer = await offer_json(uow, USER, now, "shop_test_bot")
    assert offer is not None and "won" not in offer
    assert (offer["percent"], offer["video_stars"]) == (50, 60) and offer["left"] <= 23 * 3600
