"""Promo codes: the wizard by modals and buttons, the lists, the card."""

from shop_bot.db.models.shop import User
from shop_bot.discord_ui.admin.forms import PREFIX
from shop_bot.discord_ui.layout import MAX_ROWS, ROW_WIDTH, parse_custom_id
from shop_bot.discord_ui.reply import ModalSpec, Notice
from shop_bot.repos.uow import Uow
from shop_bot.services.render import Rendered
from tests.unit.discord_ui.admin.helpers import (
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


async def test_the_promo_wizard_makes_a_code_with_modals_and_buttons(uow: Uow) -> None:
    cfg, owner = config(), await person(uow, OWNER)
    first = await press(uow, owner, cfg, adm("promow", "new"))
    assert "✏️ Свой код" in labels(first) and "🎲 Сгенерировать" in labels(first)
    typed = await modal(uow, owner, cfg, adm("promow", "ask", 0, 1, "code"))
    assert typed.name == PREFIX + "promo_field.code"
    step = await submit(uow, owner, cfg, typed, "Sale-10")
    assert "Шаг 2 из 6" in text_of(step) and "Какая скидка?" in text_of(step)
    percent = await press(uow, owner, cfg, adm("promow", "set", 0, 1, "percent=25"))
    assert "Шаг 3 из 6" in text_of(percent)
    scopes = await press(uow, owner, cfg, adm("promow", "scopes_ok"))
    assert "Шаг 4 из 6" in text_of(scopes)
    uses = await modal(uow, owner, cfg, adm("promow", "ask", 0, 1, "uses"))
    assert uses.name == PREFIX + "promo_field.uses"
    after_uses = await submit(uow, owner, cfg, uses, "50")
    assert "Шаг 5 из 6" in text_of(after_uses)
    await press(uow, owner, cfg, adm("promow", "set", 0, 1, "per_user=1"))
    expiry = await modal(uow, owner, cfg, adm("promow", "ask", 0, 1, "expiry"))
    summary = await submit(uow, owner, cfg, expiry, "31.12.2099")
    assert "Новый промокод" in text_of(summary) and "SALE-10" in text_of(summary)
    card = await press(uow, owner, cfg, adm("promow", "create"))
    assert "🏷 Промокод SALE-10" in text_of(card) and "🟢 активен" in text_of(card)
    assert isinstance(card, Rendered)
    fits_discord(card)
    promo = await uow.promos.by_code("SALE-10")
    assert promo is not None and promo.percent == 25 and promo.max_uses == 50


async def test_a_bad_typed_value_asks_again(uow: Uow) -> None:
    cfg, owner = config(), await person(uow, OWNER)
    await press(uow, owner, cfg, adm("promow", "new"))
    spec = await modal(uow, owner, cfg, adm("promow", "ask", 0, 1, "code"))
    for bad in ("!", "ab"):
        reply = await submit(uow, owner, cfg, spec, bad)
        assert isinstance(reply, Notice) and "Попробуйте ещё раз" in reply.text
    percent = await modal(uow, owner, cfg, adm("promow", "ask", 0, 1, "percent"))
    assert isinstance(await submit(uow, owner, cfg, percent, "500"), Notice)


async def test_a_lost_draft_is_told(uow: Uow) -> None:
    owner = await person(uow, OWNER)
    reply = await press(uow, owner, config(), adm("promow", "create"))
    assert isinstance(reply, Notice) and "устарел" in reply.text


async def test_generate_and_the_lists_card_toggle_who_and_delete(uow: Uow) -> None:
    cfg, owner = config(), await person(uow, OWNER)
    await press(uow, owner, cfg, adm("promow", "new"))
    assert "Шаг 2 из 6" in text_of(await press(uow, owner, cfg, adm("promow", "gen")))
    await press(uow, owner, cfg, adm("promow", "set", 0, 1, "percent=10"))
    await press(uow, owner, cfg, adm("promow", "scopes_ok"))
    await press(uow, owner, cfg, adm("promow", "set", 0, 1, "uses=inf"))
    await press(uow, owner, cfg, adm("promow", "set", 0, 1, "per_user=inf"))
    await press(uow, owner, cfg, adm("promow", "set", 0, 1, "expiry=none"))
    created = await press(uow, owner, cfg, adm("promow", "create"))
    promo = (await uow.promos.added_by_admins())[0]
    assert promo.code in text_of(created)

    main = await press(uow, owner, cfg, adm("promo"))
    assert "🟢 Активные (1)" in labels(main)
    active = await press(uow, owner, cfg, adm("promo", "act"))
    assert promo.code in text_of(active) and "1" in labels(active)
    assert isinstance(active, Rendered)
    fits_discord(active)
    assert adm("promo", "item", promo.id) in calls(active)

    off = await press(uow, owner, cfg, adm("promo", "toggle", promo.id))
    assert "⏸ выключен" in text_of(off) and "▶️ Включить" in labels(off)
    assert "пока нет" in text_of(await press(uow, owner, cfg, adm("promo", "act")))
    other = await press(uow, owner, cfg, adm("promo", "off"))
    assert promo.code in text_of(other)
    who = await press(uow, owner, cfg, adm("promo", "who", promo.id))
    assert "Пока никого" in text_of(who)
    ask = await press(uow, owner, cfg, adm("promo", "del", promo.id))
    assert "Удалить промокод" in text_of(ask)
    done = await press(uow, owner, cfg, adm("promo", "delok", promo.id))
    assert "Промокоды" in text_of(done)
    assert await uow.promos.added_by_admins() == []


async def test_editing_a_code_by_modal(uow: Uow) -> None:
    cfg, owner = config(), await person(uow, OWNER)
    await press(uow, owner, cfg, adm("promow", "new"))
    await press(uow, owner, cfg, adm("promow", "gen"))
    await press(uow, owner, cfg, adm("promow", "set", 0, 1, "percent=10"))
    await press(uow, owner, cfg, adm("promow", "scopes_ok"))
    await press(uow, owner, cfg, adm("promow", "set", 0, 1, "uses=inf"))
    await press(uow, owner, cfg, adm("promow", "set", 0, 1, "per_user=inf"))
    await press(uow, owner, cfg, adm("promow", "set", 0, 1, "expiry=none"))
    await press(uow, owner, cfg, adm("promow", "create"))
    promo = (await uow.promos.added_by_admins())[0]
    step = await press(uow, owner, cfg, adm("promow", "step", promo.id, 1, "percent"))
    assert "Какая скидка?" in text_of(step)
    spec = await modal(uow, owner, cfg, adm("promow", "ask", promo.id, 1, "percent"))
    assert spec.arg == promo.id
    card = await submit(uow, owner, cfg, spec, "40")
    assert "40%" in text_of(card)
    assert promo.percent == 40
