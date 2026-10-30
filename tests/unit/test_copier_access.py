from types import SimpleNamespace
from typing import Any

import pytest

from shop_bot.config import Settings
from shop_bot.services.copier.access import AccessError, check_source, preflight
from tests.unit.copier_job_fakes import USER, FakeBot, FakePool, FakeReader, bot_member, perms


@pytest.fixture
def config() -> Settings:
    return Settings(bot_token="1:test", tg_api_id=1, tg_api_hash="hash")  # noqa: S106


async def test_foreign_channel_is_refused_before_anything_is_written(config: Settings) -> None:
    reader = FakeReader(perms())
    bot = FakeBot({USER: SimpleNamespace(status="member"), 7: bot_member()})
    with pytest.raises(AccessError, match="владелец или администратор"):
        await preflight(bot, config, USER, "@victim", need_delete=False, pool=FakePool(reader))  # type: ignore[arg-type]
    reader.get_permissions.assert_not_called()


async def test_bot_missing_from_the_channel_gets_instructions(config: Settings) -> None:
    bot = FakeBot({})
    with pytest.raises(AccessError, match="@shop_bot"):
        await preflight(
            bot, config, USER, "@victim", need_delete=False, pool=FakePool(FakeReader())
        )  # type: ignore[arg-type]


async def test_unconfigured_copier_refuses(config: Settings) -> None:
    config.tg_api_id = None
    with pytest.raises(AccessError, match="недоступно"):
        await preflight(
            FakeBot(), config, USER, "@x", need_delete=False, pool=FakePool(FakeReader())
        )  # type: ignore[arg-type]


@pytest.mark.parametrize(
    ("user_perms", "bot_rights", "need_delete", "expected"),
    [
        (perms(), bot_member(), False, "user"),
        (perms(), bot_member(), True, "user"),
        (perms(post=False), bot_member(), False, "bot"),
        (perms(delete=False), bot_member(), True, "bot"),
        (perms(delete=False), bot_member(), False, "user"),
        (None, bot_member(), False, "bot"),
        (perms(admin=False), bot_member(), False, "bot"),
        (perms(post=False), bot_member(delete=False), True, None),
        (None, bot_member(post=False), False, None),
        (None, None, False, None),
    ],
)
async def test_writer_choice_prefers_the_premium_account(
    config: Settings, user_perms: Any, bot_rights: Any, need_delete: bool, expected: str | None
) -> None:
    members: dict[int, Any] = {USER: SimpleNamespace(status="creator")}
    if bot_rights is not None:
        members[7] = bot_rights
    reader = FakeReader(user_perms)
    pool = FakePool(reader)
    bot = FakeBot(members)
    if expected is None:
        with pytest.raises(AccessError, match=r"@shop_bot.*@copier_acc"):
            await preflight(bot, config, USER, "@mine", need_delete, pool=pool)  # type: ignore[arg-type]
        return
    writer = await preflight(bot, config, USER, "@mine", need_delete, pool=pool)  # type: ignore[arg-type]
    assert writer.kind == expected
    assert writer.client is (reader if expected == "user" else pool.bot_client)
    assert writer.label == ("@copier_acc" if expected == "user" else "бот")


async def test_invite_link_is_resolved_by_the_reader_then_checked_by_the_bot(
    config: Settings,
) -> None:
    bot = FakeBot({USER: SimpleNamespace(status="administrator"), 7: bot_member()})
    writer = await preflight(
        bot,
        config,
        USER,
        "https://t.me/+AbCdEf",
        False,
        pool=FakePool(FakeReader(perms())),  # type: ignore[arg-type]
    )
    assert writer.kind == "user"
    bot.get_chat.assert_not_called()


def test_settings_have_no_baked_in_telegram_credentials(monkeypatch: pytest.MonkeyPatch) -> None:
    for name in ("TG_API_ID", "TG_API_HASH"):
        monkeypatch.delenv(name, raising=False)
    cfg = Settings(bot_token="1:test")  # noqa: S106
    assert (cfg.tg_api_id, cfg.tg_api_hash, cfg.copier_configured) == (None, None, False)
    monkeypatch.setenv("TG_API_ID", "42")
    monkeypatch.setenv("TG_API_HASH", "abc")
    cfg = Settings(bot_token="1:test")  # noqa: S106
    assert cfg.tg_api_id == 42
    assert cfg.tg_api_hash is not None
    assert cfg.tg_api_hash.get_secret_value() == "abc"
    assert cfg.copier_configured


class SourceReader(FakeReader):
    def __init__(self, entity: Any) -> None:
        super().__init__()
        self.entity = entity

    async def get_entity(self, ref: Any) -> Any:
        if self.entity is None:
            raise ValueError("No user has that username")
        return self.entity


@pytest.mark.parametrize(
    ("entity", "error"),
    [
        (SimpleNamespace(id=1, title="News"), None),
        (None, "не найден"),
        (SimpleNamespace(id=1, first_name="Bob"), "не канал"),
    ],
)
async def test_source_is_checked_at_step_one(
    config: Settings, entity: Any, error: str | None
) -> None:
    pool = FakePool(SourceReader(entity))
    if error is None:
        await check_source(config, "@news_source", pool=pool)  # type: ignore[arg-type]
        return
    with pytest.raises(AccessError, match=error):
        await check_source(config, "@news_source", pool=pool)  # type: ignore[arg-type]
