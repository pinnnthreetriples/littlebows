"""Unit tests for repos/video_busy.py: main-channel post lookup and live-usage guards."""

from datetime import UTC, datetime

from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.games import Game, GamePlay
from shop_bot.db.models.sale import SaleChest
from shop_bot.db.models.scenarios import NewbieChest
from shop_bot.db.models.shop import Order, User
from shop_bot.db.models.video_delivery import VideoDelivery
from shop_bot.db.models.videos import VideoAlias, VideoIssue, VideoLink
from shop_bot.repos.video_busy import busy_state, has_other_role_alias, main_channel_posts

MAIN = "-100111"
STARTER = "-100222"
PREMIUM = "-100333"
NOW = datetime(2026, 12, 28, 12, 0, tzinfo=UTC).replace(tzinfo=None)


async def test_main_channel_posts_dedupes_and_filters(sessionmaker: async_sessionmaker) -> None:
    async with sessionmaker() as session:
        link = VideoLink(url="https://t.me/c/111/10", active=True)
        other = VideoLink(url="https://t.me/c/222/5", active=True)
        ext = VideoLink(url="https://mega.nz/file/abc", active=True)
        pub = VideoLink(url="https://t.me/mainchan/7", active=True)
        session.add_all([link, other, ext, pub])
        await session.flush()
        session.add_all(
            [
                VideoAlias(url="https://t.me/mainchan/10", link_id=link.id, channel_id=MAIN),
                VideoAlias(url="https://t.me/c/111/11", link_id=link.id, channel_id=MAIN),
                VideoAlias(url="https://t.me/c/222/99", link_id=other.id, channel_id=STARTER),
            ]
        )
        await session.flush()
        posts = await main_channel_posts(session, link, MAIN)
        assert posts == [(-100111, 10), (-100111, 11)]
        assert await main_channel_posts(session, link, "") == []
        assert await main_channel_posts(session, other, MAIN) == []
        assert await main_channel_posts(session, ext, MAIN) == []
        assert await main_channel_posts(session, pub, "@mainchan") == [("@mainchan", 7)]
        assert await has_other_role_alias(session, link.id, STARTER, PREMIUM) is False
        assert await has_other_role_alias(session, other.id, STARTER, PREMIUM) is True
        assert await has_other_role_alias(session, link.id, "", "") is False


async def test_has_other_role_alias_by_url_only(sessionmaker: async_sessionmaker) -> None:
    async with sessionmaker() as session:
        link = VideoLink(url="https://t.me/c/111/1", active=True)
        session.add(link)
        await session.flush()
        session.add(VideoAlias(url="https://t.me/c/333/42", link_id=link.id))
        await session.flush()
        assert await has_other_role_alias(session, link.id, STARTER, PREMIUM) is True
        assert await has_other_role_alias(session, link.id, STARTER, "") is False


async def _setup_play(session, user_id: int, req: str, *, order_status: str = "pending"):
    game = await session.get(Game, 1)
    if game is None:
        game = Game(id=1, kind="wheel", title="Колесо", enabled=True)
        session.add(game)
        await session.flush()
    order = Order(
        user_id=user_id,
        product_name="Видео",
        price_cents=0,
        total_cents=0,
        status=order_status,
        content="https://t.me/c/111/1",
        source="game",
    )
    session.add(order)
    await session.flush()
    play = GamePlay(
        user_id=user_id,
        game_id=game.id,
        free=False,
        source="bought",
        request_id=req,
        order_id=order.id,
        held_at=NOW,
        created_at=NOW,
    )
    session.add(play)
    await session.flush()
    return order, play


async def test_busy_state_detects_active_flows_and_ignores_closed(
    sessionmaker: async_sessionmaker,
) -> None:
    async with sessionmaker() as session:
        session.add(User(id=1, first_name="A"))
        free_link = VideoLink(url="https://t.me/c/111/1", active=True)
        chest_link = VideoLink(url="https://t.me/c/111/2", active=True)
        rest_link = VideoLink(url="https://t.me/c/111/3", active=True)
        sale_link = VideoLink(url="https://t.me/c/111/4", active=True)
        deck_link = VideoLink(url="https://t.me/c/111/5", active=True)
        deliv_link = VideoLink(url="https://t.me/c/111/6", active=True)
        session.add_all([free_link, chest_link, rest_link, sale_link, deck_link, deliv_link])
        await session.flush()

        # Closed / sent / cancelled references should NOT block free_link
        done_order, done_play = await _setup_play(session, 1, "r-done", order_status="delivered")
        cancel_order, _ = await _setup_play(session, 1, "r-cancel", order_status="cancelled")
        done_play.deck_sold = 0
        session.add_all(
            [
                VideoIssue(user_id=1, link_id=free_link.id, order_id=done_order.id),
                NewbieChest(
                    play_id=done_play.id, user_id=1, outcome="one", rest="gone", created_at=NOW
                ),
                VideoDelivery(
                    order_id=done_order.id,
                    position=0,
                    url=free_link.url,
                    link_id=free_link.id,
                    status="sent",
                ),
                VideoDelivery(
                    order_id=cancel_order.id,
                    position=0,
                    url=free_link.url,
                    link_id=free_link.id,
                    status="pending",
                ),
            ]
        )

        # Open newbie chest
        c_order, c_play = await _setup_play(session, 1, "r-chest")
        session.add_all(
            [
                VideoIssue(user_id=1, link_id=chest_link.id, order_id=c_order.id),
                NewbieChest(play_id=c_play.id, user_id=1, outcome=None, created_at=NOW),
            ]
        )

        # Open chest rest offer («Забрать оба»)
        r_order, r_play = await _setup_play(session, 1, "r-rest", order_status="delivered")
        r_rest_order = Order(
            user_id=1,
            product_name="Rest",
            price_cents=0,
            total_cents=0,
            status="pending",
            content=rest_link.url,
            source="game",
        )
        session.add(r_rest_order)
        await session.flush()
        r_play.deck_sold = 0
        session.add_all(
            [
                VideoIssue(user_id=1, link_id=rest_link.id, order_id=r_rest_order.id),
                NewbieChest(
                    play_id=r_play.id,
                    user_id=1,
                    outcome="one",
                    rest="held",
                    rest_order_id=r_rest_order.id,
                    created_at=NOW,
                ),
            ]
        )

        # Open sale chest
        s_order, s_play = await _setup_play(session, 1, "r-sale")
        s_play.deck_sold = 0
        session.add_all(
            [
                VideoIssue(user_id=1, link_id=sale_link.id, order_id=s_order.id),
                SaleChest(
                    play_id=s_play.id,
                    user_id=1,
                    order_id=s_order.id,
                    percent=20,
                    state="held",
                    created_at=NOW,
                ),
            ]
        )

        # Open deck hold
        d_order, _ = await _setup_play(session, 1, "r-deck")
        session.add(VideoIssue(user_id=1, link_id=deck_link.id, order_id=d_order.id))

        # Active delivery
        dl_order, _ = await _setup_play(session, 1, "r-deliv", order_status="delivering")
        session.add(
            VideoDelivery(
                order_id=dl_order.id,
                position=0,
                url=deliv_link.url,
                link_id=deliv_link.id,
                status="pending",
            )
        )
        await session.flush()

        assert not (await busy_state(session, free_link.id)).any
        assert (await busy_state(session, chest_link.id)).open_chests == 1
        assert (await busy_state(session, rest_link.id)).open_chests == 1
        assert (await busy_state(session, sale_link.id)).open_sales == 1
        assert (await busy_state(session, deck_link.id)).open_decks == 1
        assert (await busy_state(session, deliv_link.id)).active_deliveries == 1


async def test_legacy_delivery_without_link_id_matched_by_normalized_url(
    sessionmaker: async_sessionmaker,
) -> None:
    async with sessionmaker() as session:
        session.add(User(id=2, first_name="B"))
        link = VideoLink(url="https://t.me/c/111/77", active=True)
        session.add(link)
        await session.flush()
        session.add(VideoAlias(url="https://t.me/MainChan/77", link_id=link.id, channel_id=MAIN))
        order, _ = await _setup_play(session, 2, "r-legacy", order_status="delivering")
        session.add(
            VideoDelivery(
                order_id=order.id,
                position=0,
                url="http://t.me/mainchan/77/",
                link_id=None,
                status="pending",
            )
        )
        await session.flush()
        assert (await busy_state(session, link.id)).active_deliveries == 1


async def test_has_other_role_alias_checks_link_url_and_unresolved_username(
    sessionmaker: async_sessionmaker,
) -> None:
    async with sessionmaker() as session:
        # link.url itself lives in STARTER even without an alias row
        link1 = VideoLink(url="https://t.me/c/222/50", active=True)
        # alias lives in a numeric channel different from MAIN while STARTER is unresolved @name
        link2 = VideoLink(url="https://t.me/c/111/51", active=True)
        session.add_all([link1, link2])
        await session.flush()
        session.add(VideoAlias(url="https://t.me/c/999/51", link_id=link2.id, channel_id="-100999"))
        await session.flush()
        assert (
            await has_other_role_alias(
                session, link1.id, STARTER, PREMIUM, link_url=link1.url, main_channel=MAIN
            )
            is True
        )
        assert (
            await has_other_role_alias(
                session, link2.id, "@starter_unres", "", link_url=link2.url, main_channel=MAIN
            )
            is True
        )
        # normal main-channel alias should NOT be blocked by unresolved @starter
        link3 = VideoLink(url="https://t.me/c/111/52", active=True)
        session.add(link3)
        await session.flush()
        session.add(VideoAlias(url="https://t.me/c/111/53", link_id=link3.id, channel_id=MAIN))
        await session.flush()
        assert (
            await has_other_role_alias(
                session, link3.id, "@starter_unres", "", link_url=link3.url, main_channel=MAIN
            )
            is False
        )
        # Prefer numeric alias_ch over @username in main_channel_posts
        pub = VideoLink(url="https://t.me/mainchan/88", active=True)
        session.add(pub)
        await session.flush()
        session.add(VideoAlias(url=pub.url, link_id=pub.id, channel_id=MAIN))
        await session.flush()
        assert await main_channel_posts(session, pub, MAIN) == [(-100111, 88)]
        # Numeric URL without channel_id + unresolved @starter fails closed
        other_num = VideoLink(url="https://t.me/c/999/89", active=True)
        # Unresolved @main + unresolved @starter with numeric alias fails closed
        # Numeric starter + @username alias without channel_id fails closed
        session.add(other_num)
        await session.flush()
        assert await has_other_role_alias(
            session, other_num.id, "@st", "", link_url=other_num.url, main_channel=MAIN
        )
        assert await has_other_role_alias(
            session, other_num.id, "@st", "", link_url=other_num.url, main_channel="@main"
        )
        assert await has_other_role_alias(
            session, link3.id, STARTER, "", link_url="https://t.me/unknown/5", main_channel=MAIN
        )
