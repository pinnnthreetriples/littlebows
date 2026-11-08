import sqlite3
from contextlib import closing
from pathlib import Path

from shop_bot.repos.uow import Uow
from shop_bot.services import backup
from shop_bot.services.mailru_cloud import LOGIN_KEY, PASSWORD_KEY
from shop_bot.services.mailru_import import account


async def test_the_account_is_there_only_with_both_the_login_and_the_password(uow: Uow) -> None:
    assert await account(uow) is None
    await uow.settings.set(LOGIN_KEY, " shop@mail.ru ")
    assert await account(uow) is None
    await uow.settings.set(PASSWORD_KEY, " secret ")
    assert await account(uow) == ("shop@mail.ru", "secret")


def test_the_backup_keeps_the_login_but_not_the_app_password(tmp_path: Path) -> None:
    path = tmp_path / "bot.db"
    with closing(sqlite3.connect(path)) as conn:
        conn.execute("CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT)")
        conn.executemany(
            "INSERT INTO settings VALUES (?, ?)",
            [(LOGIN_KEY, "shop@mail.ru"), (PASSWORD_KEY, "secret")],
        )
        conn.commit()
    restored = tmp_path / "copy.db"
    restored.write_bytes(backup._snapshot(path))  # noqa: SLF001 - what build_archive zips
    with closing(sqlite3.connect(restored)) as conn:
        rows = dict(conn.execute("SELECT key, value FROM settings").fetchall())
    assert rows == {LOGIN_KEY: "shop@mail.ru"}
