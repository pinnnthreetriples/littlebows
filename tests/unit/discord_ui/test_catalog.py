"""The catalog views: the same screens and data as the Telegram bot, in Discord."""

from shop_bot.config import Settings
from shop_bot.db.models.tariffs import TariffPurchase
from shop_bot.db.models.videos import VideoIssue, VideoLink
from shop_bot.discord_ui.layout import MAX_ROWS, ROW_WIDTH, to_discord
from shop_bot.discord_ui.reply import ModalSpec, Notice
from shop_bot.discord_ui.screens import SOON, modal_for, screen_for
from shop_bot.keyboards.callbacks import SysCb
from shop_bot.repos.uow import Uow
from shop_bot.services.i18n import t, using
from shop_bot.services.render import Rendered
from shop_bot.webapp import discord_login as login
from tests.handlers.harness import TEST_TOKEN

USER = 7
CONFIG = Settings(
    bot_token=TEST_TOKEN, heleket_merchant_id="merchant", heleket_api_key="key"
)  # Heleket is set up: payment screens open


async def make_user(uow: Uow, lang: str = "ru"):
    user, _ = await uow.discord_users.touch(USER, "ann", "Ann", "en-US")
    user.lang = lang
    return user


def buttons(rendered: Rendered) -> list:
    return [b for row in rendered.rows for b in row]


def callbacks(rendered: Rendered) -> list[str]:
    return [b.callback for b in buttons(rendered) if b.callback]


def labels(rendered: Rendered) -> list[str]:
    return [b.text for b in buttons(rendered)]


def fits_discord(rendered: Rendered) -> None:
    screen = to_discord(rendered)
    assert len(screen.rows) <= MAX_ROWS
    assert all(len(row) <= ROW_WIDTH for row in screen.rows)
    assert all(len(b.label) <= 80 for row in screen.rows for b in row)


async def sell_videos(uow: Uow) -> None:
    uow.session.add(VideoLink(url="https://example.com/v1", media_kind="video", active=True))
    await uow.session.flush()


async def sell_tariff(uow: Uow, number: int = 1) -> None:
    tariff = await uow.tariffs.get(number)
    assert tariff is not None
    tariff.url, tariff.price_stars, tariff.price_cents = "https://mega.nz/f#k", 100, 500
    tariff.enabled = True
    await uow.session.flush()


async def test_videos_lists_the_counts_as_buttons(uow: Uow) -> None:
    await sell_videos(uow)
    user = await make_user(uow)
    reply = await screen_for(uow, ("sys", "videos", 0), user)
    assert isinstance(reply, Rendered)
    terms_options = (await uow.settings.get("video_options")).replace(" ", "").split(",")
    for count in terms_options:
        assert SysCb(name="video_confirm", arg=int(count)).pack() in callbacks(reply)
    assert any("video_custom" in c for c in callbacks(reply))
    fits_discord(reply)


async def test_videos_without_stock_is_the_coming_soon_screen(uow: Uow) -> None:
    user = await make_user(uow)
    reply = await screen_for(uow, ("sys", "videos", 0), user)
    assert isinstance(reply, Rendered)
    assert not any("video_confirm" in c for c in callbacks(reply))


async def test_custom_count_opens_a_modal_with_the_limits(uow: Uow) -> None:
    user = await make_user(uow, "en")
    reply = await screen_for(uow, ("sys", "video_custom", 0), user)
    assert isinstance(reply, ModalSpec)
    assert reply.custom_id == "m:video_count:0"
    field = reply.inputs[0]
    assert field.placeholder is not None and field.placeholder.startswith("From ")
    assert reply.title == "Number of videos"


async def test_custom_count_submit_checks_the_number(uow: Uow) -> None:
    await sell_videos(uow)
    user = await make_user(uow, "ru")
    for bad in ("abc", "", "-3", "1234567"):
        reply = await modal_for(uow, user, "video_count", 0, {"count": bad})
        with using("ru"):
            assert reply == Notice(t("Отправьте количество числом, например 4."))
    out_of_range = await modal_for(uow, user, "video_count", 0, {"count": "99999"})
    assert isinstance(out_of_range, Notice) and "99999" not in out_of_range.text
    assert out_of_range.text != t(SOON)
    ok = await modal_for(uow, user, "video_count", 0, {"count": " 1 "}, CONFIG)
    assert isinstance(ok, Rendered) and "pay_heleket" in "".join(callbacks(ok))


async def test_confirm_opens_the_payment_screen(uow: Uow) -> None:
    await sell_videos(uow)
    user = await make_user(uow)
    reply = await screen_for(uow, ("sys", "video_confirm", 1), user, CONFIG)
    assert isinstance(reply, Rendered) and "pay_heleket" in "".join(callbacks(reply))
    unset = await screen_for(uow, ("sys", "video_confirm", 1), user)  # no Heleket keys
    assert isinstance(unset, Notice) and unset.text != t(SOON)
    refused = await screen_for(uow, ("sys", "video_confirm", 999999), user, CONFIG)
    assert isinstance(refused, Notice) and refused.text != t(SOON)


async def test_full_access_lists_tariffs_on_sale(uow: Uow) -> None:
    user = await make_user(uow)
    empty = await screen_for(uow, ("sys", "full_access", 0), user)
    assert isinstance(empty, Rendered)
    assert not any("full_access_tariff" in c for c in callbacks(empty))
    await sell_tariff(uow)
    reply = await screen_for(uow, ("sys", "full_access", 0), user)
    assert isinstance(reply, Rendered)
    assert SysCb(name="full_access_tariff", arg=1).pack() in callbacks(reply)
    fits_discord(reply)


async def test_tariff_opens_the_payment_screen_or_shows_the_owned_link(uow: Uow) -> None:
    await sell_tariff(uow)
    user = await make_user(uow)
    reply = await screen_for(uow, ("sys", "full_access_tariff", 1), user, CONFIG)
    assert isinstance(reply, Rendered) and "pay_heleket" in "".join(callbacks(reply))
    gone = await screen_for(uow, ("sys", "full_access_tariff", 5), user, CONFIG)
    assert isinstance(gone, Notice) and gone.text != t(SOON)
    uow.session.add(
        TariffPurchase(
            user_id=USER,
            tariff_id=1,
            tariff_name="T",
            url="https://mega.nz/f#k",
            method="stars",
            cents=500,
            stars=100,
        )
    )
    await uow.session.flush()
    owned = await screen_for(uow, ("sys", "full_access_tariff", 1), user)
    assert isinstance(owned, Rendered) and "https://mega.nz/f#k" in owned.text


async def test_tries_shows_dollar_prices_and_the_balance(uow: Uow) -> None:
    user = await make_user(uow, "ru")
    cents = await uow.settings.get_int("game_try_price_cents")
    reply = await screen_for(uow, ("sys", "tries", 0), user)
    assert isinstance(reply, Rendered)
    packs = [b for b in buttons(reply) if b.callback and "tries_buy" in b.callback]
    assert [SysCb.unpack(b.callback).arg for b in packs] == [1, 5, 10]
    assert all("⭐" not in b.text and "$" in b.text for b in packs) or cents == 0
    assert "Попыток на счёте: 0" in reply.text
    fits_discord(reply)


async def test_tries_pack_opens_the_payment_screen(uow: Uow) -> None:
    user = await make_user(uow)
    reply = await screen_for(uow, ("sys", "tries_buy", 5), user, CONFIG)
    assert isinstance(reply, Rendered) and "pay_heleket" in "".join(callbacks(reply))
    bad = await screen_for(uow, ("sys", "tries_buy", 7), user, CONFIG)
    assert isinstance(bad, Notice) and bad.text != t(SOON)


async def test_games_without_the_web_app_say_they_are_not_set_up(uow: Uow) -> None:
    user = await make_user(uow)
    for config in (None, Settings(bot_token=TEST_TOKEN, webapp_url="")):
        reply = await screen_for(uow, ("nav", "games", 0), user, config)
        assert isinstance(reply, Rendered)
        assert "Игры пока не настроены." in reply.text
        assert not [b for b in buttons(reply) if b.web_app or b.url or b.callback == "s:tries:0"]


async def test_games_wait_for_a_playable_game(uow: Uow) -> None:
    user = await make_user(uow)
    reply = await screen_for(uow, ("sys", "play", 0), user, CONFIG)
    assert isinstance(reply, Rendered) and "Игры скоро появятся" in reply.text
    assert not [b for b in buttons(reply) if b.url]


async def test_games_open_the_web_app_with_a_one_time_login_link(uow: Uow) -> None:
    user = await make_user(uow)
    await sell_videos(uow)
    game = await uow.games.game_by_kind("wheel")
    assert game is not None
    game.enabled = True
    games_config = Settings(bot_token=TEST_TOKEN, webapp_url="https://games.test")
    reply = await screen_for(uow, ("nav", "games", 0), user, games_config)
    assert isinstance(reply, Rendered)
    (play,) = [b for b in buttons(reply) if b.url]
    assert play.url is not None and play.url.startswith("https://games.test/auth/discord?t=")
    token = play.url.split("?t=")[1]
    assert login.verify(TEST_TOKEN, login.LINK, token).user_id == USER
    assert "s:tries:0" in callbacks(reply) and "Попыток на счёте: 0" in reply.text
    fits_discord(reply)


async def test_luck_reminder_switches(uow: Uow) -> None:
    user = await make_user(uow)
    shop_user = await uow.users.get(USER)
    assert shop_user is not None
    off = await screen_for(uow, ("sys", "luck_remind_off", 0), user)
    assert off == Notice("Напоминания выключены.") and not shop_user.luck_reminder
    on = await screen_for(uow, ("sys", "luck_remind_on", 0), user)
    assert on == Notice("Напоминания включены.") and shop_user.luck_reminder


async def issue(uow: Uow, number: int, url: str = "") -> int:
    link = VideoLink(url=url or f"https://t.me/c/1/{number}", media_kind="video", active=True)
    uow.session.add(link)
    await uow.session.flush()
    row = VideoIssue(user_id=USER, link_id=link.id)
    uow.session.add(row)
    await uow.session.flush()
    return row.id


async def test_empty_archive_says_so(uow: Uow) -> None:
    user = await make_user(uow, "ru")
    reply = await screen_for(uow, ("sys", "archive", 0), user)
    assert isinstance(reply, Rendered) and "личного архива" in reply.text


async def test_archive_pages_with_a_button_per_video(uow: Uow) -> None:
    ids = [await issue(uow, n) for n in range(1, 13)]
    user = await make_user(uow, "ru")
    first = await screen_for(uow, ("sys", "archive", 1), user)
    assert isinstance(first, Rendered)
    assert "Видео получено: 12" in first.text
    opened = [c for c in callbacks(first) if "archive_video" in c]
    assert len(opened) == 10
    assert SysCb(name="archive_video", arg=ids[-1]).pack() in opened  # the newest first
    assert SysCb(name="archive", arg=2).pack() in callbacks(first)  # the pager
    fits_discord(first)
    second = await screen_for(uow, ("sys", "archive", 2), user)
    assert isinstance(second, Rendered)
    assert len([c for c in callbacks(second) if "archive_video" in c]) == 2
    assert "2 / 2" in labels(second)
    assert "Видео №2" in second.text
    fits_discord(second)


async def test_archive_lists_links_with_a_url_mark_and_tariffs(uow: Uow) -> None:
    await issue(uow, 1, url="https://example.com/a_b_c")
    uow.session.add(
        TariffPurchase(
            user_id=USER,
            tariff_id=None,
            tariff_name="Полный",
            url="https://mega.nz/f#k",
            method="stars",
            cents=500,
            stars=100,
        )
    )
    await uow.session.flush()
    user = await make_user(uow, "ru")
    reply = await screen_for(uow, ("sys", "archive", 1), user)
    assert isinstance(reply, Rendered)
    assert "💎 Полный: https://mega.nz/f#k" in reply.text
    assert not any("archive_video" in c for c in callbacks(reply))
    units = reply.text.encode("utf-16-le")  # entity offsets count UTF-16 code units
    marks = {
        units[e.offset * 2 : (e.offset + e.length) * 2].decode("utf-16-le")
        for e in reply.entities
        if e.type == "url"
    }
    assert marks == {"https://example.com/a_b_c", "https://mega.nz/f#k"}


async def test_archive_video_button_refuses_a_video_that_is_not_yours(uow: Uow) -> None:
    user = await make_user(uow)
    with using("ru"):
        assert await screen_for(uow, ("sys", "archive_video", 3), user) == Notice(
            t("Этот товар больше недоступен.")
        )
