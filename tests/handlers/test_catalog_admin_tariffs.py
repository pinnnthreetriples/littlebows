"""«💎 Полный доступ»: the list, a tariff's card and its buttons, called straight."""

from collections.abc import AsyncIterator

import pytest
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.tariffs import FullAccessTariff, TariffPurchase
from shop_bot.handlers.admin.tariff_inputs import on_new
from shop_bot.handlers.admin.tariffs import tariffs_section
from shop_bot.repos.uow import Uow
from shop_bot.services.errors import Notice
from tests.handlers.direct_messaging import Panel, labels, packed


@pytest.fixture
async def panel(uow: Uow, sessionmaker: async_sessionmaker) -> AsyncIterator[Panel]:
    panel = Panel(uow, sessionmaker)
    yield panel
    await panel.close()


async def _tariff(panel: Panel, **fields: object) -> FullAccessTariff:
    tariff = await panel.ctx.uow.tariffs.add("Годовой")
    for name, value in fields.items():
        setattr(tariff, name, value)
    await panel.ctx.uow.flush()
    return tariff


async def test_a_new_tariff_is_asked_for_then_listed_without_prices(panel: Panel) -> None:
    ask = await tariffs_section(panel.ctx, packed("tariffs", "add"))
    assert ask.text.startswith("Новый тариф. Как он называется?")
    await on_new(panel.message("Годовой"), panel.ctx, await panel.input_payload())
    listing = await tariffs_section(panel.ctx, packed("tariffs", "list"))
    assert "⛔ Годовой · ⭐ — · $ —" in labels(listing)
    assert "➕ Добавить тариф" in labels(listing) and listing.text.startswith("💎 Полный доступ")


async def test_the_list_marks_a_tariff_for_sale_with_both_prices(panel: Panel) -> None:
    await _tariff(panel, url="https://mega.nz/x", price_stars=500, price_cents=550)
    listing = await tariffs_section(panel.ctx, packed("tariffs", "list"))
    assert "✅ Годовой · ⭐ 500 · $5.50" in labels(listing)


async def test_the_card_says_what_is_missing_and_how_many_bought(panel: Panel) -> None:
    tariff = await _tariff(panel, description="Все видео. " * 60)
    total = len(await panel.ctx.uow.tariffs.all())
    card = await tariffs_section(panel.ctx, packed("tariffs", "item", tariff.id))
    assert (
        "⛔ скрыт от покупателей: нет ссылки, нет цены в звёздах, нет цены в долларах" in card.text
    )
    assert "🔗 Ссылка: не задана" in card.text and "⭐ Цена: не задана" in card.text
    assert f"🔢 Место в списке: {total} из {total}" in card.text and "📊 Куплено: 0" in card.text
    assert "…" in card.text and "▶️ Включить продажу" not in labels(card)
    assert {"✏️ Название", "✏️ Описание", "📊 Покупки (0)", "🗑 Удалить"} <= set(labels(card))


async def test_the_toggle_pauses_and_resumes_the_sale(panel: Panel) -> None:
    tariff = await _tariff(panel, url="u", price_stars=5, price_cents=100)
    paused = await tariffs_section(panel.ctx, packed("tariffs", "toggle", tariff.id))
    assert paused.toast == "Продажа приостановлена" and not tariff.enabled
    assert "⏸ на паузе, покупатели его не видят" in paused.text
    assert "▶️ Включить продажу" in labels(paused)
    resumed = await tariffs_section(panel.ctx, packed("tariffs", "toggle", tariff.id))
    assert resumed.toast == "Продажа включена" and "✅ в продаже" in resumed.text


async def test_up_and_down_move_the_tariff_in_the_list(panel: Panel) -> None:
    first, second = await _tariff(panel), await _tariff(panel)
    total = len(await panel.ctx.uow.tariffs.all())
    up = await tariffs_section(panel.ctx, packed("tariffs", "up", second.id))
    assert f"🔢 Место в списке: {total - 1} из {total}" in up.text
    assert [t.id for t in (await panel.ctx.uow.tariffs.all())[-2:]] == [second.id, first.id]
    down = await tariffs_section(panel.ctx, packed("tariffs", "down", second.id))
    assert f"🔢 Место в списке: {total} из {total}" in down.text


@pytest.mark.parametrize(
    ("action", "start", "kind"),
    [
        ("name", "Название тарифа (до", "tariff_name"),
        ("text", "", "tariff_text"),
        ("url", "Ссылка на архив этого тарифа", "tariff_url"),
        ("stars", "Цена в звёздах Telegram", "tariff_stars"),
        ("cents", "Цена в долларах", "tariff_cents"),
    ],
)
async def test_each_edit_button_asks_for_its_value(
    panel: Panel, action: str, start: str, kind: str
) -> None:
    tariff = await _tariff(panel)
    ask = await tariffs_section(panel.ctx, packed("tariffs", action, tariff.id))
    assert start in ask.text
    assert (await panel.input_payload())["kind"] == kind


async def test_deleting_asks_first_and_keeps_the_buyers_link(panel: Panel) -> None:
    uow = panel.ctx.uow
    tariff = await _tariff(panel)
    await uow.users.touch(7, "buyer", "Покупатель", None)
    await uow.tariffs.add_purchase(
        TariffPurchase(
            user_id=7, tariff_id=tariff.id, tariff_name="Годовой", url="u",
            method="stars", cents=0, stars=500,
        )
    )  # fmt: skip
    ask = await tariffs_section(panel.ctx, packed("tariffs", "delask", tariff.id))
    assert "Удалить тариф «Годовой»?" in ask.text and "Отмена" in labels(ask)
    gone = await tariffs_section(panel.ctx, packed("tariffs", "del", tariff.id))
    assert gone.toast == "Тариф удалён" and "➕ Добавить тариф" in labels(gone)
    assert await uow.tariffs.get(tariff.id) is None
    assert (await uow.tariffs.purchases_of(7))[0].tariff_id is None


async def test_the_purchases_list_shows_who_paid_how_and_cuts_after_twenty(panel: Panel) -> None:
    uow = panel.ctx.uow
    tariff = await _tariff(panel)
    await uow.users.touch(7, "buyer", "Покупатель", None)
    pays = [("stars", 500, 0, None), ("cryptobot", 0, 550, None), ("promo", 0, 0, "FREE")]
    for method, stars, cents, code in pays:
        await uow.tariffs.add_purchase(
            TariffPurchase(
                user_id=7, tariff_id=tariff.id, tariff_name="Годовой", url="u",
                method=method, cents=cents, stars=stars, promo_code=code,
            )
        )  # fmt: skip
    shown = await tariffs_section(panel.ctx, packed("tariffs", "buys", tariff.id))
    assert "всего 3" in shown.text and "@buyer (id 7) · ⭐ 500" in shown.text
    assert "· $5.50" in shown.text and "бесплатно (FREE)" in shown.text
    for _ in range(20):
        await uow.tariffs.add_purchase(
            TariffPurchase(
                user_id=7, tariff_id=tariff.id, tariff_name="Годовой", url="u",
                method="stars", cents=0, stars=1,
            )
        )  # fmt: skip
    long = await tariffs_section(panel.ctx, packed("tariffs", "buys", tariff.id))
    assert "всего 23" in long.text and "…показаны последние 20" in long.text
    assert "⬅️ К тарифу" in labels(long)


async def test_a_deleted_tariff_is_not_found(panel: Panel) -> None:
    with pytest.raises(Notice, match="Тариф не найден"):
        await tariffs_section(panel.ctx, packed("tariffs", "item", 999))
