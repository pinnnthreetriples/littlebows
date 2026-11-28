"""The admins: who may add and remove them, Discord ids included."""

from shop_bot.db.models.shop import User
from shop_bot.discord_ui.admin.forms import PREFIX
from shop_bot.discord_ui.layout import MAX_ROWS, ROW_WIDTH, parse_custom_id
from shop_bot.discord_ui.reply import ModalSpec, Notice
from shop_bot.repos.uow import Uow
from shop_bot.services.render import Rendered
from tests.unit.discord_ui.admin.helpers import (
    ADMIN,
    GUEST,
    OWNER,
    TG_MAIN,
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


async def test_the_main_admin_adds_and_removes_a_discord_admin(uow: Uow) -> None:
    cfg, owner = config(), await person(uow, OWNER)
    helper = await person(uow, GUEST, "Cleo")
    listing = await press(uow, owner, cfg, adm("admins"))
    assert "Главный админ в Discord" in text_of(listing)
    assert "Добавленных в боте пока нет." in text_of(listing)
    spec = await modal(uow, owner, cfg, adm("admins", "add"))
    assert spec.name == PREFIX + "admin_add"
    done = await submit(uow, owner, cfg, spec, str(GUEST))
    assert "теперь админ" in text_of(done) and f"({GUEST})" in text_of(done)
    await uow.commit()
    assert isinstance(await press(uow, helper, cfg, adm("menu")), Rendered)
    assert isinstance(await press(uow, helper, cfg, adm("admins")), Notice)  # but is not main
    assert "🗑 1" in labels(done)
    ask = await press(uow, owner, cfg, adm("admins", "del", GUEST))
    assert "Убрать" in text_of(ask)
    removed = await press(uow, owner, cfg, adm("admins", "delok", GUEST))
    assert "Админ убран" in text_of(removed)
    await uow.commit()  # the admins are remembered until a change is committed
    assert isinstance(await press(uow, helper, cfg, adm("menu")), Notice)


async def test_adding_admins_by_tag_a_telegram_user_and_the_errors(uow: Uow) -> None:
    cfg, owner = config(), await person(uow, OWNER)
    await add_telegram_user(uow)
    spec = await modal(uow, owner, cfg, adm("admins", "add"))
    again = await submit(uow, owner, cfg, spec, "@nobody")
    assert isinstance(again, Notice) and "Не нашёл" in again.text
    already = await submit(uow, owner, cfg, spec, str(ADMIN))
    assert isinstance(already, Notice)  # not seen yet or an admin from DISCORD_ADMIN_IDS
    await person(uow, ADMIN)
    already = await submit(uow, owner, cfg, spec, str(ADMIN))
    assert isinstance(already, Notice) and "уже админ" in already.text
    # a Telegram user is added without the Telegram bot being there (the command is skipped)
    added = await submit(uow, owner, cfg, spec, "@bob")
    assert isinstance(added, Rendered) and "теперь админ" in added.text
    assert await uow.admins.has(555)
    await uow.commit()
    gone = await press(uow, owner, cfg, adm("admins", "delok", 555))
    assert "Админ убран" in text_of(gone)
    await uow.commit()
    missing = await press(uow, owner, cfg, adm("admins", "delok", 555))
    assert isinstance(missing, Notice)


async def test_the_telegram_main_admin_rule_is_kept(uow: Uow) -> None:
    from shop_bot.services import admins

    cfg = config()
    assert admins.is_main(cfg, TG_MAIN) and admins.is_main(cfg, OWNER)
    assert not admins.is_main(cfg, ADMIN) and not admins.is_main(cfg, 7)
    assert not admins.is_main(config(discord_admin_ids=()), OWNER)
