"""«💎 Полный доступ» in Discord: the list, the card, the typed values as modals."""

from shop_bot.discord_ui.admin.forms import PREFIX
from shop_bot.discord_ui.reply import ModalSpec, Notice
from shop_bot.repos.uow import Uow
from shop_bot.services.render import Rendered
from shop_bot.services.tariffs import for_sale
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


async def test_a_tariff_is_made_and_set_up_with_modals(uow: Uow) -> None:
    owner, cfg = await person(uow, OWNER), config()
    assert "➕ Добавить тариф" in labels(await press(uow, owner, cfg, adm("tariffs")))
    new = await modal(uow, owner, adm("tariffs", "add"))
    assert new.name == PREFIX + "tariff_new"
    card = await submit(uow, owner, cfg, new, "Всё и сразу")
    assert "💎 Всё и сразу" in text_of(card) and "скрыт от покупателей" in text_of(card)
    assert isinstance(card, Rendered)
    fits_discord(card)
    tariff = (await uow.tariffs.all())[-1]
    link = await modal(uow, owner, adm("tariffs", "url", tariff.id))
    assert link.name == PREFIX + "tariff_url" and link.arg == tariff.id
    await submit(uow, owner, cfg, link, "https://mega.nz/folder/x")
    stars = await modal(uow, owner, adm("tariffs", "stars", tariff.id))
    await submit(uow, owner, cfg, stars, "500")
    assert not for_sale(tariff)  # the dollars are still missing
    cents = await modal(uow, owner, adm("tariffs", "cents", tariff.id))
    done = await submit(uow, owner, cfg, cents, "9,99")
    assert "✅ в продаже" in text_of(done)
    assert for_sale(tariff) and tariff.price_cents == 999 and tariff.price_stars == 500


async def test_a_tariff_without_a_stars_price_is_not_on_sale(uow: Uow) -> None:
    owner, cfg = await person(uow, OWNER), config()
    tariff = await uow.tariffs.add("Архив")
    tariff.url, tariff.price_cents = "https://mega.nz/folder/x", 500
    listing = await press(uow, owner, cfg, adm("tariffs"))
    assert f"{len(await uow.tariffs.all())}. ⛔ Архив · ⭐ — · $5" in text_of(listing)
    card = await press(uow, owner, cfg, adm("tariffs", "item", tariff.id))
    assert "нет цены в звёздах" in text_of(card)


async def test_a_modal_shows_what_is_set_now_and_a_bad_value_is_refused(uow: Uow) -> None:
    owner, cfg = await person(uow, OWNER), config()
    tariff = await uow.tariffs.add("Архив")
    tariff.price_cents, tariff.url = 1250, "https://mega.nz/folder/x"
    name = await modal(uow, owner, adm("tariffs", "name", tariff.id))
    assert name.inputs[0].default == "Архив"
    cents = await modal(uow, owner, adm("tariffs", "cents", tariff.id))
    assert cents.inputs[0].default == "12.50"
    bad = await submit(uow, owner, cfg, cents, "много")
    assert isinstance(bad, Notice) and "Попробуйте ещё раз" in bad.text
    stars = await modal(uow, owner, adm("tariffs", "stars", tariff.id))
    assert isinstance(await submit(uow, owner, cfg, stars, "0"), Notice)
    url = await modal(uow, owner, adm("tariffs", "url", tariff.id))
    cleared = await submit(uow, owner, cfg, url, "-")
    assert "🔗 Ссылка: не задана" in text_of(cleared) and tariff.url is None


async def test_the_description_keeps_its_formatting_until_the_text_is_changed(uow: Uow) -> None:
    owner, cfg = await person(uow, OWNER), config()
    tariff = await uow.tariffs.add("Архив")
    tariff.description = "Старое"
    tariff.entities = [{"type": "bold", "offset": 0, "length": 6}]
    spec = await modal(uow, owner, adm("tariffs", "text", tariff.id))
    assert spec.inputs[0].default == "Старое" and not spec.inputs[0].required
    await submit(uow, owner, cfg, spec, "Старое")
    assert tariff.entities
    changed = await submit(uow, owner, cfg, spec, "Новое описание")
    assert "Новое описание" in text_of(changed) and not tariff.entities
    await submit(uow, owner, cfg, spec, "-")
    assert tariff.description == ""


async def test_pause_order_purchases_and_delete_work_as_in_telegram(uow: Uow) -> None:
    owner, cfg = await person(uow, OWNER), config()
    first, second = await uow.tariffs.add("Первый"), await uow.tariffs.add("Второй")
    total = len(await uow.tariffs.all())
    listing = await press(uow, owner, cfg, adm("tariffs"))
    assert adm("tariffs", "item", first.id) in calls(listing)
    fits_discord(listing)
    moved = await press(uow, owner, cfg, adm("tariffs", "down", first.id))
    assert f"Место в списке: {total} из {total}" in text_of(moved)
    paused = await press(uow, owner, cfg, adm("tariffs", "toggle", second.id))
    assert isinstance(paused, Rendered) and not second.enabled
    assert "Покупки" in text_of(await press(uow, owner, cfg, adm("tariffs", "buys", second.id)))
    ask = await press(uow, owner, cfg, adm("tariffs", "delask", second.id))
    assert "🗑 Да, удалить" in labels(ask)
    await press(uow, owner, cfg, adm("tariffs", "del", second.id))
    assert second.id not in [t.id for t in await uow.tariffs.all()]


async def test_a_missing_tariff_is_a_notice(uow: Uow) -> None:
    owner = await person(uow, OWNER)
    gone = await press(uow, owner, config(), adm("tariffs", "item", 999))
    assert isinstance(gone, Notice) and "не найден" in gone.text
