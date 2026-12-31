"""The player has one personal draw across the shop, all games and gifts."""

import pytest
from sqlalchemy import select

from shop_bot.db.models.video_delivery import VideoDelivery
from shop_bot.db.models.video_peek import VideoPeek
from shop_bot.db.models.videos import VideoIssue
from shop_bot.repos import video_pool
from shop_bot.repos.uow import Uow
from shop_bot.repos.video_removal import VideoRemovalBlocked
from shop_bot.repos.video_sequence import NEVER
from shop_bot.repos.video_starter import ENABLED
from shop_bot.services import video_starter
from shop_bot.services.channel_posts import ChannelVideo
from shop_bot.services.errors import Notice
from shop_bot.services.games import award, chest_rest, peek
from shop_bot.services.video_starter import capacity, pick, pick_choices
from tests.unit.starter_fakes import BUYER, ORDINARY, buy, setup
from tests.unit.starter_game_fakes import expected
from tests.unit.test_peek_queue import FakeBot, config, step
from tests.video_stock import stock


async def test_sixteen_shuffled_starters_then_five_regular_in_bulk(sessionmaker, monkeypatch):
    await setup(sessionmaker, count=16)
    draws = []

    def reverse(remaining):
        draws.append(len(remaining))
        remaining.reverse()

    monkeypatch.setattr(video_starter, "shuffle", reverse)
    first = await buy(sessionmaker, count=11)
    second = await buy(sessionmaker, count=10)
    assert first == expected(16)[::-1][:11]
    assert second[:5] == expected(16)[:5]
    assert set(second[5:]) <= set(ORDINARY)
    assert len(set(first + second)) == 21 and draws == [16, 5]


async def test_rounds_persist_across_sessions_and_a_new_video_joins_once(sessionmaker, monkeypatch):
    async with sessionmaker() as session:
        uow = Uow(session)
        await stock(uow, ORDINARY)
        await uow.commit()
    monkeypatch.setattr(video_pool, "shuffle", lambda ids: ids.sort())
    assert await buy(sessionmaker, count=8) == ORDINARY
    monkeypatch.setattr(video_pool, "shuffle", lambda ids: ids.sort(reverse=True))
    assert await buy(sessionmaker, count=3) == ORDINARY[::-1][:3]
    async with sessionmaker() as session:
        uow = Uow(session)
        await stock(uow, ["https://mega.nz/new"])
        await uow.commit()
    assert await buy(sessionmaker, count=6) == ["https://mega.nz/new", *ORDINARY[:5][::-1]]
    assert len(set(await buy(sessionmaker, count=9))) == 9
    async with sessionmaker() as session:
        assert (
            list(await session.scalars(select(VideoIssue.round_number).order_by(VideoIssue.id)))
            == [1] * 8 + [2] * 9 + [3] * 9
        )


async def test_open_chests_and_owned_videos_never_fill_a_gap(uow):
    await uow.users.touch(BUYER, None, "Buyer", None)
    await uow.settings.set(peek.SWITCH, "1")
    await stock(uow, ORDINARY[:6])
    first = await pick(uow, BUYER, 2)
    await uow.videos.issue(BUYER, None, first)
    held = await pick_choices(uow, BUYER, 3)
    user = await uow.users.get(BUYER)
    order, _ = await award.give_videos(uow, user, 3, hold_until=NEVER, chosen=held)
    await uow.commit()
    assert await capacity(uow, BUYER) == 1
    assert await pick_choices(uow, BUYER, 3) is None
    with pytest.raises(Notice):
        await pick(uow, BUYER, 2)
    last = await pick(uow, BUYER, 1)
    assert set(last).isdisjoint([*held, *first])
    assert await peek.reel_previews(uow, BUYER) == await peek.addresses(uow, last)
    await uow.deck.take_out(order, await uow.deck.cards(order.id))
    assert set(await pick_choices(uow, BUYER, 4)) == set([*held, *last])


async def test_starter_reservation_cannot_be_removed_before_return(sessionmaker):
    await setup(sessionmaker)
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.users.touch(BUYER, None, "Buyer", None)
        user = await uow.users.get(BUYER)
        order, _ = await award.give_videos(uow, user, 3, hold_until=NEVER)
        await uow.settings.set(ENABLED, "0")
        await uow.commit()
        with pytest.raises(VideoRemovalBlocked):
            await uow.videos.remove_links(order.content.splitlines())


@pytest.mark.parametrize("split", [True, False])
async def test_readdressed_post_does_not_leak_from_a_declined_chest(uow, split):
    await uow.users.touch(BUYER, None, "Buyer", None)
    urls = [f"https://t.me/test_chan/{i + 1}" for i in range(3)]
    await stock(uow, urls)
    links = await uow.video_starter.resolve(urls)
    user = await uow.users.get(BUYER)
    order, _ = await award.give_videos(uow, user, 3, hold_until=NEVER, chosen=links)
    await uow.videos.capture(
        ChannelVideo(-1001234567890, 2, "test_chan", "file2", "unique2", "video")
    )
    assert links[1].url != urls[1]
    cards = await uow.deck.cards(order.id)
    if split:
        rest = await chest_rest.part(uow, order, cards[1:], NEVER)
        assert rest.content.splitlines() == urls[1:]
    else:
        order.content = "\n".join(await uow.deck.take_out(order, cards[1:]))
    assert order.content == urls[0]
    queued = select(VideoDelivery.link_id).where(VideoDelivery.order_id == order.id)
    assert list(await uow.session.scalars(queued)) == [links[0].id]


async def test_wait_for_the_sheet_and_repair_a_lost_automatic_one(sessionmaker, tmp_path):
    settings = config(tmp_path)
    settings.peeks_dir.mkdir()
    async with sessionmaker() as session:
        session.info["peeks_dir"] = settings.peeks_dir
        uow = Uow(session)
        await uow.settings.set(peek.SWITCH, "1")
        await uow.videos.add_links(ORDINARY)
        assert await capacity(uow, BUYER) == 0
        links = await uow.video_starter.resolve(ORDINARY)
        states = ["failed", "off", "none", "big", "ready", "ready", "ready", "ready"]
        for link, state in zip(links, states, strict=True):
            session.add(
                VideoPeek(
                    link_id=link.id,
                    state=state,
                    token=str(link.id),
                    attempts=3,
                    manual=link == links[-1],
                )
            )
        await uow.commit()
        assert await peek.reel_previews(uow, BUYER) == []
        peek.file_of(settings.peeks_dir, str(links[4].id)).write_bytes(b"ready")
        assert await pick(uow, BUYER, 1) == [links[4]]
        await uow.commit()
    assert await step(FakeBot(None), sessionmaker, settings)
    async with sessionmaker() as session:
        states = list(await session.scalars(select(VideoPeek.state).order_by(VideoPeek.link_id)))
        assert states == ["failed", "off", "none", "big", "ready", "failed", "failed", "ready"]


async def test_a_new_channel_file_gets_a_sheet_before_joining_the_draw(sessionmaker, tmp_path):
    from tests.unit.test_peek_cut import clip

    settings = config(tmp_path)
    bot = FakeBot(clip(tmp_path / "post.mp4", 2))
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.settings.set(peek.SWITCH, "1")
        url = "https://t.me/c/1234567890/123"
        await uow.videos.add_links([url])
        (link,) = await uow.video_starter.resolve([url])
        session.add(VideoPeek(link_id=link.id, state="none", attempts=3))
        await uow.commit()
        assert await capacity(uow, BUYER) == 0
        await uow.videos.capture(ChannelVideo(-1001234567890, 123, None, "new", "unique", "video"))
        await uow.commit()
        assert await peek.reel_previews(uow, BUYER) == []
    assert await step(bot, sessionmaker, settings)
    async with sessionmaker() as session:
        session.info["peeks_dir"] = settings.peeks_dir
        uow = Uow(session)
        row = await uow.peeks.get(link.id)
        assert row.state == "ready"
        assert peek.file_of(settings.peeks_dir, row.token).stat().st_size > 0
        assert await peek.reel_previews(uow, BUYER) == [peek.address(row.token)]
        assert [v.id for v in await pick(uow, BUYER, 1)] == [link.id]
