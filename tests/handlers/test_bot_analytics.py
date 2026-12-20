"""The bot's own analytics events (shop_bot/analytics.py): /start with the tag of the link that brought the player,
and every screen a button opens; never the admin's, never his Telegram ID, never a write that was rolled back."""

from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot import analytics
from shop_bot.anon import anon_id
from shop_bot.repos.uow import Uow
from tests.analytics_capture import SALT, Recorder
from tests.handlers.harness import USER_ID, Chatter


def _of(events: Recorder, name: str) -> list[dict]:
    return [e["properties"] for e in events.events if e["event"] == name]


async def test_start_carries_the_first_links_tag(
    client: Chatter, analytics_events: Recorder
) -> None:
    await client.say("/start tiktok-1")
    assert _of(analytics_events, "bot_start") == [{"came_from": "tiktok-1", "new": True}]
    # the screens a /start and its buttons opened, in order: the language first for a new player
    screens = [p["screen"] for p in _of(analytics_events, "screen_view")]
    assert screens[0] == "language" and len(screens) >= 2
    await client.say("/start channel_b")  # a later link: the source stays the first one
    assert _of(analytics_events, "bot_start")[-1] == {"came_from": "tiktok-1", "new": False}
    assert {e["distinct_id"] for e in analytics_events.events} == {anon_id(SALT, USER_ID)}
    assert str(USER_ID) not in repr(analytics_events.events)


async def test_a_button_sends_the_screen_it_opened(
    client: Chatter, analytics_events: Recorder
) -> None:
    await client.say("/start")
    before = len(_of(analytics_events, "screen_view"))
    await client.press_data("n:main")
    assert _of(analytics_events, "screen_view")[before:] == [{"screen": "main"}]
    assert _of(analytics_events, "bot_start")[0]["came_from"] == "none"


async def test_the_admin_sends_nothing(admin: Chatter, analytics_events: Recorder) -> None:
    await admin.say("/start ad")
    await admin.press_data("n:main")
    assert analytics_events.events == []


def test_a_tag_is_kept_only_when_it_cannot_be_anything_else() -> None:
    assert analytics.source_of(None) == "none"
    assert analytics.source_of("  ") == "none"
    assert analytics.source_of("VK_Ads") == "vk_ads"
    assert analytics.source_of("web") == "web"
    # a number could be someone's ID, free text could be anything: neither leaves the server
    assert analytics.source_of("123456789") == "other"
    assert analytics.source_of("hello world") == "other"
    assert analytics.source_of("a" * 33) == "other"
    assert analytics.source_of("ref_123456789") == "other"
    assert analytics.source_of("ads_2026") == "ads_2026"


async def test_a_rolled_back_write_sends_nothing(
    sessionmaker: async_sessionmaker, analytics_events: Recorder
) -> None:
    async with sessionmaker() as session:
        uow = Uow(session)
        analytics.on_commit(uow, USER_ID, "screen_view", {"screen": "main"})
        await uow.rollback()
        await uow.commit()
        assert analytics_events.events == []
        analytics.on_commit(uow, USER_ID, "screen_view", {"screen": "videos"})
        await uow.commit()
    assert _of(analytics_events, "screen_view") == [{"screen": "videos"}]


async def test_a_link_the_bot_handles_itself_is_its_source(
    client: Chatter, analytics_events: Recorder
) -> None:
    """/start videos (the Mini App's offer) stores no tag: the new player's source is the link's kind."""
    await client.say("/start videos")
    assert _of(analytics_events, "bot_start") == [{"came_from": "videos", "new": True}]
