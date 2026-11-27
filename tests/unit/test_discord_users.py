import pytest

from shop_bot.config import Settings
from shop_bot.repos.uow import Uow


async def test_touch_creates_then_updates(uow: Uow) -> None:
    user, created = await uow.discord_users.touch(5, "ann", "Ann", "en-US")
    assert created
    assert (user.username, user.display_name, user.locale, user.lang) == (
        "ann",
        "Ann",
        "en-US",
        None,
    )
    assert not user.banned
    assert user.last_seen_at is not None

    user, created = await uow.discord_users.touch(5, "ann2", "Anna", "ru")
    assert not created
    assert (user.username, user.display_name, user.locale) == ("ann2", "Anna", "ru")


async def test_get_and_set_lang(uow: Uow) -> None:
    assert await uow.discord_users.get(9) is None
    await uow.discord_users.touch(9, None, "Bob", None)
    await uow.discord_users.set_lang(9, "ru")
    await uow.commit()
    user = await uow.discord_users.get(9)
    assert user is not None
    assert user.lang == "ru"


def test_lowercase_env_key_is_read(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("bot_token", "1:abc")
    monkeypatch.setenv("discord_bot_token", "discord-secret")
    token = Settings().discord_bot_token
    assert token is not None
    assert token.get_secret_value() == "discord-secret"


def test_discord_token_is_off_by_default(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("bot_token", "1:abc")
    monkeypatch.delenv("discord_bot_token", raising=False)
    assert Settings().discord_bot_token is None
