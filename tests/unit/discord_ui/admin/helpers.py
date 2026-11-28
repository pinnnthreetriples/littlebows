"""Shared pieces for the admin panel tests: the people, a config, and "press this" / "submit
that" as the Discord client would route them."""

from shop_bot.config import Settings
from shop_bot.db.models.discord import DiscordUser
from shop_bot.discord_ui.reply import ModalSpec, Reply
from shop_bot.discord_ui.screens import modal_for, screen_for
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.repos.uow import Uow
from shop_bot.services.render import Rendered

OWNER = 2**54 + 1  # the main admin in Discord
ADMIN = 2**54 + 2  # a second one, from DISCORD_ADMIN_IDS
GUEST = 2**54 + 3  # nobody
TG_MAIN = 42


def config(**kwargs: object) -> Settings:
    found: dict[str, object] = {
        "bot_token": "1:test",
        "admin_ids": (TG_MAIN,),
        "discord_admin_ids": (OWNER, ADMIN),
    }
    return Settings(**{**found, **kwargs})  # type: ignore[arg-type]


async def person(uow: Uow, user_id: int, name: str = "Ann") -> DiscordUser:
    user, _ = await uow.discord_users.touch(user_id, name.lower(), name, "ru")
    user.lang = "ru"
    return user


def adm(
    section: str, action: str = "list", item_id: int = 0, page: int = 1, value: str = ""
) -> str:
    return AdmCb(section=section, action=action, item_id=item_id, page=page, value=value).pack()


async def press(uow: Uow, user: DiscordUser, cfg: Settings, packed: str) -> Reply:
    """A click on a panel button with this callback."""
    return await screen_for(uow, ("adm", packed, 0), user, cfg)


async def submit(uow: Uow, user: DiscordUser, cfg: Settings, spec: ModalSpec, text: str) -> Reply:
    """What the admin typed into the modal that `spec` opened."""
    return await modal_for(uow, user, spec.name, spec.arg, {"value": text}, cfg)


def text_of(reply: Reply) -> str:
    assert isinstance(reply, Rendered), reply
    return reply.text


def labels(reply: Reply) -> list[str]:
    assert isinstance(reply, Rendered), reply
    return [b.text for row in reply.rows for b in row]


def calls(reply: Reply) -> list[str]:
    assert isinstance(reply, Rendered), reply
    return [b.callback for row in reply.rows for b in row if b.callback]
