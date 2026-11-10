import pytest
from aiogram import Bot

from shop_bot.db.models.shop import Order
from shop_bot.repos.uow import Uow
from shop_bot.services.channel_posts import is_telegram_url, resolve_channel_urls
from shop_bot.services.errors import Notice
from shop_bot.services.goods import goods_screen
from tests.handlers.harness import TEST_TOKEN, RecordingSession

UNSUPPORTED = [
    "https://t.me/+invite",
    "https://t.me/joinchat/invite",
    "https://t.me/my_channel",
    "https://t.me/s/my_channel/1",
    "https://telegram.me/my_channel/1",
    "https://www.telegram.dog/my_channel",
    "https://T.ME./my_channel",
    "https://private_archive.t.me/42",
    "tg://privatepost?channel=123&post=1",
]


@pytest.mark.parametrize("url", [*UNSUPPORTED, "https://t.me/c/123/1"])
def test_telegram_url_detection_includes_invites_aliases_and_private_posts(url):
    assert is_telegram_url(url)


@pytest.mark.parametrize(
    "url",
    [
        "https://mega.nz/file/abc#key",
        "https://cloud.mail.ru/public/abc/123",
        "https://t.me.example.com/video",
        "https://example.com/?redirect=https://t.me/channel",
        "https://[invalid",
    ],
)
def test_external_links_are_not_classified_as_telegram(url):
    assert not is_telegram_url(url)


@pytest.mark.parametrize("url", UNSUPPORTED)
async def test_import_rejects_telegram_addresses_that_are_not_video_posts(url):
    session = RecordingSession()
    with pytest.raises(Notice, match="отдельный пост"):
        await resolve_channel_urls(Bot(TEST_TOKEN, session=session), [url])
    assert not session.calls


@pytest.mark.parametrize("url", UNSUPPORTED)
async def test_video_goods_never_show_unsupported_telegram_links(sessionmaker, url):
    session = RecordingSession()
    order = Order(
        user_id=12345,
        product_name="Видео",
        price_cents=100,
        total_cents=100,
        status="delivered",
        source="video",
        content=f"https://t.me/c/123/1\n{url}\nhttps://mega.nz/file/abc#key",
    )
    async with sessionmaker() as db:
        with pytest.raises(Notice, match="временно недоступно"):
            await goods_screen(
                Uow(db), Bot(TEST_TOKEN, session=session), order, "video_bought", "", False
            )
    assert not session.calls


async def test_import_keeps_external_file_links():
    urls = ["https://mega.nz/file/abc#key", "https://cloud.mail.ru/public/abc/123"]
    assert await resolve_channel_urls(Bot(TEST_TOKEN, session=RecordingSession()), urls) == urls


async def test_legacy_unsupported_telegram_sources_can_still_be_resolved_for_removal():
    bot = Bot(TEST_TOKEN, session=RecordingSession())
    assert await resolve_channel_urls(bot, UNSUPPORTED, allow_unsupported=True) == UNSUPPORTED
