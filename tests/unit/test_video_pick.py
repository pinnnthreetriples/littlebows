from shop_bot.db.models.videos import VideoIssue
from shop_bot.repos.uow import Uow

USER = 1
URLS = [f"https://cloud.mail.ru/public/video{n}" for n in range(20)]


async def _archive(uow: Uow, had: list[str]) -> dict[str, int]:
    """Puts URLS into the archive and hands the user the ones in `had`, one after another."""
    await uow.users.touch(USER, None, "Тест", None)
    await uow.videos.add_links(URLS)
    await uow.session.flush()
    ids = {link.url: link.id for link in await uow.videos.pick(USER, len(URLS))}
    for url in had:
        uow.session.add(VideoIssue(user_id=USER, link_id=ids[url]))
        await uow.session.flush()
    return ids


async def test_a_single_video_is_a_new_one_and_not_always_the_same(uow: Uow) -> None:
    had = URLS[:5]
    await _archive(uow, had)

    picked = [(await uow.videos.pick(USER, 1))[0].url for _ in range(40)]

    assert not set(picked) & set(had)
    assert len(set(picked)) > 1


async def test_several_videos_are_all_different_and_all_new(uow: Uow) -> None:
    had = URLS[:5]
    await _archive(uow, had)

    links = await uow.videos.pick(USER, 6)

    urls = [link.url for link in links]
    assert len(set(urls)) == 6
    assert not set(urls) & set(had)


async def test_when_few_are_new_the_rest_are_the_ones_got_longest_ago(uow: Uow) -> None:
    had = URLS[:-1]
    await _archive(uow, had)

    links = await uow.videos.pick(USER, 3)

    assert [link.url for link in links] == [URLS[-1], had[0], had[1]]


async def test_every_user_has_their_own_history(uow: Uow) -> None:
    await _archive(uow, URLS[:-1])
    await uow.users.touch(2, None, "Другой", None)

    others = {link.url for link in await uow.videos.pick(2, len(URLS))}

    assert others == set(URLS)


async def test_nothing_is_picked_from_an_empty_archive(uow: Uow) -> None:
    assert await uow.videos.pick(USER, 1) == []
