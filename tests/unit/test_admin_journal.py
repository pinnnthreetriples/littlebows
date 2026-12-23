"""The admins' journal itself (services/admin_journal.py): what a row may hold, that it lives and
dies with the change it tells of, that no secret gets in, and that old rows go."""

from collections.abc import Iterator
from datetime import timedelta

import pytest
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.admin_actions import TARGET_MAX, VALUE_MAX, AdminAction
from shop_bot.repos.settings import DEFAULTS
from shop_bot.repos.uow import Uow
from shop_bot.services import admin_journal
from shop_bot.services.admin_journal_words import ACTIONS, SETTINGS, SILENT
from shop_bot.services.entities import utf16_len
from shop_bot.services.lifetime import utc_now
from shop_bot.services.mailru_cloud import LOGIN_KEY, PASSWORD_KEY
from shop_bot.services.stars_bot import SECRET_KEYS
from tests.journal_rows import journal

OWNER = 42
TOKEN = "123456789:AAF-made-up-token-of-a-test-bot-0001"  # noqa: S105
LINKS = ("https://mega.nz/folder/a#key", "t.me/c/123/45", "tg://resolve?domain=x", "mega.nz/f/x")


@pytest.fixture(autouse=True)
def forget(monkeypatch: pytest.MonkeyPatch) -> Iterator[None]:
    monkeypatch.setattr(admin_journal, "_trimmed", None)
    yield


async def test_a_text_that_is_too_long_is_cut_and_never_refused(
    sessionmaker: async_sessionmaker,
) -> None:
    async with sessionmaker() as session:
        uow = Uow(session)
        admin_journal.note(uow, OWNER, "ban", "я" * 5000, "🎁" * 5000, "a\n\n b")
        await uow.commit()
    [(_, _, target, before, after)] = await journal(sessionmaker)
    assert len(target) == TARGET_MAX and target.endswith("…")
    assert utf16_len(before) <= VALUE_MAX and before.endswith("🎁…")
    assert after == "a b"


async def test_a_rollback_takes_the_row_with_the_change(sessionmaker: async_sessionmaker) -> None:
    async with sessionmaker() as session:
        uow = Uow(session)
        admin_journal.watch(uow, OWNER)
        await uow.settings.set("video_price_cents", "500")
        admin_journal.note(uow, OWNER, "ban", "кто-то")
        await uow.flush()
        assert await uow.admin_actions.count() == 2
        await uow.rollback()
        await uow.commit()
        assert await uow.settings.get("video_price_cents") == "100"
    assert await journal(sessionmaker) == []


async def test_a_unit_of_work_of_nobody_writes_nothing(sessionmaker: async_sessionmaker) -> None:
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.settings.set("video_price_cents", "500")
        admin_journal.note(uow, uow.actor, "ban", "кто-то")
        await uow.commit()
    assert await journal(sessionmaker) == []


async def test_the_same_value_saved_again_is_no_news(sessionmaker: async_sessionmaker) -> None:
    async with sessionmaker() as session:
        uow = Uow(session)
        admin_journal.watch(uow, OWNER)
        await uow.settings.set("video_price_stars", "80")  # the default, no row in the table yet
        await uow.settings.set("video_price_stars", "80")
        await uow.commit()
    assert await journal(sessionmaker) == []


@pytest.mark.parametrize("key", [*SECRET_KEYS, LOGIN_KEY, PASSWORD_KEY])
async def test_no_secret_setting_gets_into_the_journal(
    sessionmaker: async_sessionmaker, key: str
) -> None:
    old, new = "old-hidden-value@x", "new-hidden-value@x"
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.settings.set(key, old)
        admin_journal.watch(uow, OWNER)
        await uow.settings.set(key, new)
        await uow.settings.set(key, "")
        await uow.commit()
    rows = await journal(sessionmaker)
    assert "hidden-value" not in str(rows)
    assert len(rows) == (key in SETTINGS)  # it changed; or its own action tells of it


def test_every_secret_setting_is_hidden() -> None:
    for key in (*SECRET_KEYS, LOGIN_KEY, PASSWORD_KEY):
        assert SETTINGS.get(key, ("", None))[1] is None, key


def test_every_setting_with_a_default_has_a_name_or_is_left_out_on_purpose() -> None:
    assert set(DEFAULTS) - set(SETTINGS) == SILENT


@pytest.mark.parametrize("secret", [TOKEN, *LINKS])
async def test_a_link_or_a_token_inside_a_text_is_covered(
    sessionmaker: async_sessionmaker, secret: str
) -> None:
    async with sessionmaker() as session:
        uow = Uow(session)
        admin_journal.note(uow, OWNER, "broadcast", f"вот {secret} тут", secret, f"x {secret}")
        await uow.commit()
    rows = await journal(sessionmaker)
    assert secret not in str(rows) and "вот " in rows[0][2] and " тут" in rows[0][2]


async def test_rows_older_than_180_days_go_once_a_day(sessionmaker: async_sessionmaker) -> None:
    now = utc_now()

    async def old_row(days: int) -> None:
        async with sessionmaker() as session:
            at = now - timedelta(days=days)
            session.add(AdminAction(at=at, admin_id=OWNER, action="ban", target=str(days)))
            await session.commit()

    async def trim(moment_days: int = 0) -> list[str]:
        async with sessionmaker() as session:
            await admin_journal.trim_journal(Uow(session), now + timedelta(days=moment_days))
        return [row[2] for row in await journal(sessionmaker)]

    for days in (181, 179, 0):
        await old_row(days)
    assert await trim() == ["179", "0"]
    await old_row(300)
    assert await trim() == ["179", "0", "300"]  # the same day: nothing is asked of the database
    assert await trim(1) == ["179", "0"]


def test_every_action_has_words() -> None:
    assert all(words and not words.isascii() for words in ACTIONS.values())
