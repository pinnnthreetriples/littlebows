"""Who is an admin.

An admin is anyone in ADMIN_IDS (.env) or in the table `admins` (added in the bot). The FIRST id of
ADMIN_IDS is the main admin (`Settings.main_admin_id`), and the first of DISCORD_ADMIN_IDS is
the main one in Discord: only they add and remove the others, and
only they see «👮 Админы». Everybody else has all the other rights.

`is_admin` is the ONE check: the bot's context middleware, the menu's admin key, the notification
targets and the Mini App's admin API all call it. The admins from the table are remembered on the
config object between requests (`AdminCache`); `add` and `remove` forget them once their change
is committed, and a read that began before a change never stores its answer (`generation`)."""

from shop_bot.config import Settings
from shop_bot.repos.uow import Uow
from shop_bot.services.errors import Notice
from shop_bot.services.i18n import mark
from shop_bot.services.identity import is_discord

BLOCKED = mark("Доступ закрыт.")  # told to a user an admin blocked, in the bot and the games
MAIN_ONLY = "Админов добавляет и удаляет только главный админ."


async def db_ids(uow: Uow, config: Settings) -> frozenset[int]:
    cache = config.admin_cache
    if cache.ids is not None:
        return cache.ids
    generation = cache.generation
    ids = frozenset(await uow.admins.ids())
    if cache.generation == generation:  # nothing changed while the table was being read
        cache.ids = ids
    return ids


def forget(config: Settings) -> None:
    cache = config.admin_cache
    cache.ids = None
    cache.generation += 1


async def is_admin(uow: Uow, config: Settings, user_id: int) -> bool:
    return (
        user_id in config.admin_ids
        or user_id in config.discord_admin_ids
        or user_id in await db_ids(uow, config)
    )


async def all_ids(uow: Uow, config: Settings) -> list[int]:
    """Every Telegram admin, the ones from ADMIN_IDS first (in their order). Discord admins are
    left out: these ids are for messages sent through Telegram."""
    extra = sorted(
        i for i in await db_ids(uow, config) - set(config.admin_ids) if not is_discord(i)
    )
    return [*config.admin_ids, *extra]


def discord_main(config: Settings) -> int | None:
    """The Discord counterpart of the main admin: the first id of DISCORD_ADMIN_IDS."""
    return config.discord_admin_ids[0] if config.discord_admin_ids else None


def is_main(config: Settings, user_id: int) -> bool:
    return user_id == config.main_admin_id or user_id == discord_main(config)


def require_main(config: Settings, user_id: int) -> None:
    if not is_main(config, user_id):
        raise Notice(MAIN_ONLY)


async def add(uow: Uow, config: Settings, actor: int, user_id: int) -> None:
    """Makes `user_id` an admin. They must have started the bot (the table has their name)."""
    require_main(config, actor)
    if user_id in config.admin_ids or user_id in config.discord_admin_ids:
        raise Notice("Этот человек уже админ.")
    if await uow.admins.has(user_id):  # the table, not the cache
        raise Notice("Этот человек уже админ.")
    if await uow.users.get(user_id) is None:
        raise Notice("Этот человек ещё не запускал бота: пусть нажмёт /start, потом добавьте его.")
    await uow.admins.add(user_id, actor)
    uow.after_commit(lambda: forget(config))


async def remove(uow: Uow, config: Settings, actor: int, user_id: int) -> None:
    """Takes the admin rights back. The admins of ADMIN_IDS are changed in .env, not here."""
    require_main(config, actor)
    if not await uow.admins.remove(user_id):
        raise Notice("Этого админа нет в списке. Админов из .env меняют только в .env.")
    uow.after_commit(lambda: forget(config))
