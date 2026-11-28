"""Users: the list, the card, the search and what an admin gives."""

from shop_bot.db.models.shop import User
from shop_bot.db.models.videos import VideoDiscordSource, VideoLink
from shop_bot.discord_ui.admin.forms import PREFIX
from shop_bot.discord_ui.layout import MAX_ROWS, ROW_WIDTH, parse_custom_id
from shop_bot.discord_ui.reply import ModalSpec, Notice
from shop_bot.repos.uow import Uow
from shop_bot.services.render import Rendered
from tests.unit.discord_ui.admin.helpers import (
    ADMIN,
    GUEST,
    OWNER,
    adm,
    calls,
    config,
    labels,
    person,
    press,
    submit,
    text_of,
)


async def modal(uow: Uow, user, cfg, packed: str) -> ModalSpec:
    reply = await press(uow, user, cfg, packed)
    assert isinstance(reply, ModalSpec), reply
    return reply


def fits_discord(screen: Rendered) -> None:
    assert len(screen.rows) <= MAX_ROWS
    assert all(0 < len(row) <= ROW_WIDTH for row in screen.rows)
    ids = calls(screen)
    assert len(ids) == len(set(ids))
    assert all(parse_custom_id(i) is not None for i in ids)


async def add_telegram_user(uow: Uow, user_id: int = 555, name: str = "Bob") -> User:
    user = User(id=user_id, first_name=name, username=name.lower())
    uow.add(user)
    await uow.flush()
    return user


async def test_users_list_card_and_ban(uow: Uow) -> None:
    cfg, owner = config(), await person(uow, OWNER)
    await add_telegram_user(uow)
    listing = await press(uow, owner, cfg, adm("users"))
    assert "👥 Пользователи: 2" in text_of(listing) and "@bob" in text_of(listing)
    assert isinstance(listing, Rendered)
    fits_discord(listing)
    card = await press(uow, owner, cfg, adm("users", "card", 555))
    assert "ID: 555" in text_of(card) and "🚫 Заблокировать" in labels(card)
    assert isinstance(card, Rendered)
    fits_discord(card)
    banned = await press(uow, owner, cfg, adm("users", "ban", 555))
    assert "🚫 Заблокирован" in text_of(banned) and "✅ Разблокировать" in labels(banned)
    user = await uow.users.get(555)
    assert user is not None and user.banned
    unbanned = await press(uow, owner, cfg, adm("users", "unban", 555))
    assert "✅ Разблокирован" in text_of(unbanned)
    assert isinstance(await press(uow, owner, cfg, adm("users", "card", 999)), Notice)


async def test_an_admin_cannot_be_banned_from_discord(uow: Uow) -> None:
    owner = await person(uow, OWNER)
    await person(uow, ADMIN)
    reply = await press(uow, owner, config(), adm("users", "ban", ADMIN))
    assert isinstance(reply, Notice) and "Админа" in reply.text


async def test_find_a_user_by_id_by_tag_and_by_mention(uow: Uow) -> None:
    cfg, owner = config(), await person(uow, OWNER)
    await add_telegram_user(uow)
    await person(uow, GUEST, "Cleo")
    spec = await modal(uow, owner, cfg, adm("users", "find"))
    assert spec.name == PREFIX + "user_find" and spec.inputs[0].key == "value"
    assert "ID: 555" in text_of(await submit(uow, owner, cfg, spec, "555"))
    assert "ID: 555" in text_of(await submit(uow, owner, cfg, spec, "@bob"))
    assert f"ID: {GUEST}" in text_of(await submit(uow, owner, cfg, spec, f"<@{GUEST}>"))
    missing = await submit(uow, owner, cfg, spec, "@nobody")
    assert isinstance(missing, Notice) and "Не нашёл" in missing.text


async def test_give_tries(uow: Uow) -> None:
    cfg, owner = config(), await person(uow, OWNER)
    await add_telegram_user(uow)
    spec = await modal(uow, owner, cfg, adm("users", "tries", 555))
    assert spec.arg == 555 and spec.name == PREFIX + "user_tries"
    for bad in ("0", "abc", "100000"):
        assert isinstance(await submit(uow, owner, cfg, spec, bad), Notice)
    done = await submit(uow, owner, cfg, spec, "5")
    assert "Выдано попыток: 5" in text_of(done)
    user = await uow.users.get(555)
    assert user is not None and user.bonus_tries == 5


async def test_give_tries_to_a_discord_user_needs_no_telegram(uow: Uow) -> None:
    cfg, owner = config(), await person(uow, OWNER)
    await person(uow, GUEST, "Cleo")
    spec = await modal(uow, owner, cfg, adm("users", "tries", GUEST))
    done = await submit(uow, owner, cfg, spec, "3")
    assert "Выдано попыток: 3" in text_of(done)


async def test_give_videos_to_a_discord_user_takes_them_from_the_archive_channel(
    uow: Uow,
) -> None:
    cfg, owner = config(), await person(uow, OWNER)
    await person(uow, GUEST, "Cleo")
    link = VideoLink(url="https://discord.com/channels/1/2/3")
    uow.add(link)
    await uow.flush()
    uow.add(VideoDiscordSource(link_id=link.id, guild_id=1, channel_id=2, message_id=3))
    await uow.commit()
    spec = await modal(uow, owner, cfg, adm("users", "videos", GUEST))
    assert spec.name == PREFIX + "user_videos"
    reply = await submit(uow, owner, cfg, spec, "2")
    assert "Выдано видео: 1" in text_of(reply)


async def test_give_videos_asks_for_a_number_and_needs_videos(uow: Uow) -> None:
    cfg, owner = config(), await person(uow, OWNER)
    await add_telegram_user(uow)
    spec = await modal(uow, owner, cfg, adm("users", "videos", 555))
    assert isinstance(await submit(uow, owner, cfg, spec, "x"), Notice)
    empty = await submit(uow, owner, cfg, spec, "2")
    assert isinstance(empty, Notice) and "В архиве нет видео" in empty.text


async def test_user_archive(uow: Uow) -> None:
    cfg, owner = config(), await person(uow, OWNER)
    await add_telegram_user(uow)
    reply = await press(uow, owner, cfg, adm("users", "archive", 555))
    assert "Архив Bob: 0" in text_of(reply)
