"""«🔔 Автоуведомления» in Discord: the numbered list, the card, the values typed in modals."""

from shop_bot.discord_ui.admin.forms import PREFIX
from shop_bot.discord_ui.reply import ModalSpec, Notice
from shop_bot.repos.uow import Uow
from shop_bot.services.render import Rendered
from tests.unit.discord_ui.admin.helpers import (
    OWNER,
    adm,
    calls,
    config,
    fits_discord,
    labels,
    person,
    press,
    submit,
    text_of,
)


async def modal(uow: Uow, user, packed: str) -> ModalSpec:
    reply = await press(uow, user, config(), packed)
    assert isinstance(reply, ModalSpec), reply
    return reply


async def test_a_notice_is_made_from_the_numbered_list_and_opens_as_a_card(uow: Uow) -> None:
    owner, cfg = await person(uow, OWNER), config()
    card = await press(uow, owner, cfg, adm("notices", "new"))
    assert isinstance(card, Rendered) and text_of(card).startswith("🔔 «")
    fits_discord(card)
    assert not any(label.startswith("Не слать") for label in labels(card))
    listing = await press(uow, owner, cfg, adm("notices"))
    assert isinstance(listing, Rendered)
    assert "1. " in listing.text and "➕ Новое уведомление" in labels(listing)
    assert labels(listing)[0] == "1"
    fits_discord(listing)
    notice = (await uow.notices.all())[0]
    assert adm("notices", "item", notice.id) in calls(listing)


async def test_the_card_of_a_notice_with_a_promo_code_and_a_timer_fits_a_message(
    uow: Uow,
) -> None:
    owner, cfg = await person(uow, OWNER), config()
    notice = (await press_new(uow, owner, cfg))[1]
    notice.promo_value, notice.timer = 15, True
    card = await press(uow, owner, cfg, adm("notices", "item", notice.id))
    assert isinstance(card, Rendered)
    assert "⏳ Таймер: вкл" in labels(card) and "📝 Строки про промокод" in labels(card)
    fits_discord(card)
    lines = await press(uow, owner, cfg, adm("notices", "lines", notice.id))
    fits_discord(lines)  # type: ignore[arg-type]


async def press_new(uow: Uow, owner, cfg):
    card = await press(uow, owner, cfg, adm("notices", "new"))
    return card, (await uow.notices.all())[-1]


async def test_a_value_is_typed_in_a_modal_that_shows_it_and_checks_it(uow: Uow) -> None:
    owner, cfg = await person(uow, OWNER), config()
    _, notice = await press_new(uow, owner, cfg)
    spec = await modal(uow, owner, adm("notices", "field", notice.id, value="title"))
    assert spec.name == PREFIX + "notice_field.title" and spec.arg == notice.id
    assert spec.inputs[0].default == notice.title
    done = await submit(uow, owner, cfg, spec, "Скидка новичкам")
    assert isinstance(done, Rendered) and notice.title == "Скидка новичкам"
    delay = await modal(uow, owner, adm("notices", "field", notice.id, value="delay"))
    await submit(uow, owner, cfg, delay, "2ч")
    assert notice.delay_minutes == 120
    discount = await modal(uow, owner, adm("notices", "field", notice.id, value="promo_value"))
    bad = await submit(uow, owner, cfg, discount, "500")
    assert isinstance(bad, Notice) and "Попробуйте ещё раз" in bad.text
    await submit(uow, owner, cfg, discount, "20%")
    assert notice.promo_value == 20


async def test_a_line_keeps_its_formatting_until_its_text_is_changed(uow: Uow) -> None:
    owner, cfg = await person(uow, OWNER), config()
    _, notice = await press_new(uow, owner, cfg)
    spec = await modal(uow, owner, adm("notices", "field", notice.id, value="code_line"))
    assert spec.inputs[0].paragraph and "{code}" in (spec.inputs[0].default or "")
    wrong = await submit(uow, owner, cfg, spec, "без кода")
    assert isinstance(wrong, Notice) and "{code}" in wrong.text
    done = await submit(uow, owner, cfg, spec, "Ваш код: {code}")
    assert isinstance(done, Rendered) and "Ваш код: {code}" in text_of(done)


async def test_the_example_is_shown_in_the_panel_with_a_way_back(uow: Uow) -> None:
    owner, cfg = await person(uow, OWNER), config()
    _, notice = await press_new(uow, owner, cfg)
    notice.promo_value = 10
    sample = await press(uow, owner, cfg, adm("notices", "test", notice.id))
    assert isinstance(sample, Rendered) and "⬅️ К уведомлению" in labels(sample)
    assert adm("notices", "item", notice.id) in calls(sample)
    assert await uow.notices.counts(notice.id) == {}  # nothing was sent, nothing was issued


async def test_switches_and_removal(uow: Uow) -> None:
    owner, cfg = await person(uow, OWNER), config()
    _, notice = await press_new(uow, owner, cfg)
    was = notice.enabled
    await press(uow, owner, cfg, adm("notices", "toggle", notice.id))
    assert notice.enabled is not was
    ask = await press(uow, owner, cfg, adm("notices", "del", notice.id))
    assert "Да, удалить" in labels(ask)
    gone = await press(uow, owner, cfg, adm("notices", "delok", notice.id))
    assert isinstance(gone, Rendered) and await uow.notices.get(notice.id) is None
