"""Who is an admin: ADMIN_IDS in order, the admins added in the bot, and the cache between them."""

import pytest
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.repos.uow import Uow
from shop_bot.services import admins
from shop_bot.services.errors import Notice

MAIN, OTHER, NEWBIE = 5, 7, 20


def _config(ids: object = (MAIN, OTHER)) -> Settings:
    return Settings(bot_token="1:test", admin_ids=ids)  # type: ignore[call-arg]  # noqa: S106


@pytest.mark.parametrize(
    ("raw", "expected"),
    [("5, 7,5", (5, 7)), ("7,5", (7, 5)), ("", ()), (frozenset({3}), (3,)), ([9, 8], (9, 8))],
)
def test_the_first_admin_id_is_the_main_admin(raw: object, expected: tuple[int, ...]) -> None:
    config = _config(raw)
    assert config.admin_ids == expected
    assert config.main_admin_id == (expected[0] if expected else None)


def test_the_env_value_is_read_in_order(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("ADMIN_IDS", "30, 10")
    monkeypatch.setenv("BOT_TOKEN", "1:test")
    config = Settings()  # type: ignore[call-arg]
    assert config.admin_ids == (30, 10) and config.main_admin_id == 30


async def test_is_admin_covers_env_and_added_admins(sessionmaker: async_sessionmaker) -> None:
    config = _config()
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.users.touch(NEWBIE, None, "Новый", None)
        assert not await admins.is_admin(uow, config, NEWBIE)
        await admins.add(uow, config, MAIN, NEWBIE)
        await uow.commit()
        assert await admins.is_admin(uow, config, NEWBIE)
        assert await admins.is_admin(uow, config, OTHER)
        assert not await admins.is_admin(uow, config, 999)
        assert await admins.all_ids(uow, config) == [MAIN, OTHER, NEWBIE]
        await admins.remove(uow, config, MAIN, NEWBIE)
        await uow.commit()
        assert not await admins.is_admin(uow, config, NEWBIE)


async def test_only_the_main_admin_changes_the_list(sessionmaker: async_sessionmaker) -> None:
    config = _config()
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.users.touch(NEWBIE, None, "Новый", None)
        for actor in (OTHER, NEWBIE, 999):
            with pytest.raises(Notice, match="только главный админ"):
                await admins.add(uow, config, actor, NEWBIE)
        await admins.add(uow, config, MAIN, NEWBIE)
        with pytest.raises(Notice, match="только главный админ"):
            await admins.remove(uow, config, OTHER, NEWBIE)
        with pytest.raises(Notice, match="уже админ"):
            await admins.add(uow, config, MAIN, NEWBIE)
        with pytest.raises(Notice, match="Админов из .env"):
            await admins.remove(uow, config, MAIN, OTHER)


async def test_someone_who_never_started_the_bot_cannot_be_added(
    sessionmaker: async_sessionmaker,
) -> None:
    async with sessionmaker() as session:
        with pytest.raises(Notice, match="ещё не запускал бота"):
            await admins.add(Uow(session), _config(), MAIN, NEWBIE)


async def test_the_cache_is_dropped_only_once_a_change_is_committed(
    sessionmaker: async_sessionmaker,
) -> None:
    config = _config()
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.users.touch(NEWBIE, None, "Новый", None)
        await uow.commit()
        assert not await admins.is_admin(uow, config, NEWBIE)
        assert config.admin_cache.ids == frozenset()
        await admins.add(uow, config, MAIN, NEWBIE)
        assert config.admin_cache.ids == frozenset()  # not committed yet: nothing is forgotten
        await uow.commit()
        assert config.admin_cache.ids is None
        assert await admins.is_admin(uow, config, NEWBIE)


async def test_a_read_that_began_before_a_change_does_not_keep_its_stale_answer(
    sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    config = _config()
    async with sessionmaker() as session:
        uow = Uow(session)
        real = uow.admins.ids

        async def read_while_a_change_lands() -> list[int]:
            found = await real()
            admins.forget(config)  # another request committed a change meanwhile
            return found

        monkeypatch.setattr(uow.admins, "ids", read_while_a_change_lands)
        assert await admins.db_ids(uow, config) == frozenset()
        assert config.admin_cache.ids is None  # the stale answer was not stored
