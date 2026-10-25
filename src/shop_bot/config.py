from functools import cached_property
from typing import Annotated
from zoneinfo import ZoneInfo

from pydantic import Field, SecretStr, field_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    bot_token: SecretStr
    admin_ids: Annotated[frozenset[int], NoDecode] = Field(default=frozenset())
    admin_chat_id: int | None = None
    database_url: str = "sqlite+aiosqlite:///data/bot.db"
    timezone: str = "Europe/Moscow"
    seed_demo: bool = False

    orbchain_api_key: SecretStr | None = None
    orbchain_api_base: str = ""

    cryptobot_token: SecretStr | None = None
    cryptobot_api_base: str = ""

    stars_bot_token: SecretStr | None = None

    @field_validator("admin_ids", mode="before")
    @classmethod
    def _split_ids(cls, value: object) -> object:
        if isinstance(value, str):
            return frozenset(int(part) for part in value.replace(" ", "").split(",") if part)
        return value

    @field_validator(
        "admin_chat_id", "orbchain_api_key", "cryptobot_token", "stars_bot_token", mode="before"
    )
    @classmethod
    def _empty_is_unset(cls, value: object) -> object:
        return None if value == "" else value

    @cached_property
    def tz(self) -> ZoneInfo:
        return ZoneInfo(self.timezone)
