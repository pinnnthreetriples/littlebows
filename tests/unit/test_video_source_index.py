import pytest
from sqlalchemy import event, insert, select

from shop_bot.db.models.videos import VideoAlias, VideoIssue, VideoLink
from shop_bot.repos.uow import Uow
from shop_bot.repos.video_aliases import targets
from shop_bot.repos.video_starter import CHANNEL
from shop_bot.services.channel_posts import CHANNEL_KEY

SOURCE = "-1001234567890"
PUBLIC = "https://t.me/oldchannel/"
NUMERIC = "https://t.me/c/1234567890/"


@pytest.mark.parametrize("shared", [False, True])
async def test_configuring_a_thousand_posts_reads_each_archive_table_once(sessionmaker, shared):
    async with sessionmaker() as session:
        uow = Uow(session)
        # Explicitly separate the existing source being assigned from the main archive.
        await uow.settings.set(CHANNEL_KEY, "-1009999999999")
        if shared:
            link = VideoLink(url=NUMERIC + "1", file_unique_id="shared")
            uow.add(link)
            await uow.flush()
            await session.execute(
                insert(VideoAlias),
                [
                    {"url": prefix + str(n), "link_id": link.id}
                    for n in range(1, 1001)
                    for prefix in (PUBLIC, NUMERIC)
                ],
            )
        else:
            await session.execute(
                insert(VideoLink),
                [{"url": PUBLIC + str(n), "file_unique_id": f"u{n}"} for n in range(1, 1001)],
            )
        await uow.commit()
        reads = []

        def record(_connection, _cursor, statement, _parameters, _context, _many):
            if statement.lstrip().upper().startswith("SELECT"):
                if "video_links" in statement or "video_aliases" in statement:
                    reads.append(statement)

        engine = sessionmaker.kw["bind"].sync_engine
        event.listen(engine, "before_cursor_execute", record)
        try:
            assert await uow.video_channels.configure(
                CHANNEL, SOURCE, usernames={"@oldchannel", "oldchannel", "OLDCHANNEL"}
            )
            await uow.commit()
        finally:
            event.remove(engine, "before_cursor_execute", record)
        # The index load reads links and aliases once each; the third read is the premium guard.
        assert len(reads) == 3
        assert len(await uow.video_starter.inventory()) == (1 if shared else 1000)
        urls = [prefix + str(n) for n in (1, 500, 1000) for prefix in (PUBLIC, NUMERIC)]
        resolved = await targets(session, urls)
        assert set(resolved) == set(urls)
        for n in (1, 500, 1000):
            assert resolved[PUBLIC + str(n)].id == resolved[NUMERIC + str(n)].id


async def test_later_posts_follow_chained_merges_without_rebinding_other_sources(sessionmaker):
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.settings.set(CHANNEL_KEY, "-1009999999999")
        links = [
            VideoLink(url=url, file_unique_id="shared")
            for url in (PUBLIC + "3", NUMERIC + "2", PUBLIC + "1")
        ]
        for link in links:
            uow.add(link)
        await uow.flush()
        mappings = {
            PUBLIC + "1": links[2].id,
            NUMERIC + "3": links[0].id,
            NUMERIC + "1": links[1].id,
            PUBLIC + "2": links[1].id,
            NUMERIC + "2": links[0].id,
            PUBLIC + "4": links[2].id,
            NUMERIC + "4": links[2].id,
            "https://t.me/foreignname/7": links[2].id,
            "https://t.me/c/2222222222/7": links[2].id,
        }
        for url, link_id in mappings.items():
            uow.add(
                VideoAlias(
                    url=url, link_id=link_id, channel_id=SOURCE if url == PUBLIC + "1" else None
                )
            )
        await uow.users.touch(9001, None, "Buyer", None)
        await uow.videos.issue(9001, None, links)
        await uow.commit()
        assert await uow.video_channels.configure(CHANNEL, SOURCE, usernames={"oldchannel"})
        await uow.commit()
        urls = [prefix + str(n) for n in range(1, 5) for prefix in (PUBLIC, NUMERIC)]
        resolved = await targets(session, urls)
        assert set(resolved) == set(urls)
        assert {link.id for link in resolved.values()} == {links[0].id}
        assert set(await session.scalars(select(VideoIssue.link_id))) == {links[0].id}
        assert [link.id for link in await uow.video_starter.inventory()] == [links[0].id]
        assert (await session.get(VideoAlias, "https://t.me/foreignname/7")).channel_id is None
        assert (await session.get(VideoAlias, PUBLIC + "4")).channel_id == SOURCE
