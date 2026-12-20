"""«🏷 Промокоды»: the lists, a card, who used a code and the wizard, called straight."""

from collections.abc import AsyncIterator
from datetime import timedelta

import pytest
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.shop import PromoCode, PromoUse
from shop_bot.handlers.admin.promo_wizard import on_field, wizard_section
from shop_bot.handlers.admin.promos import promo_section
from shop_bot.repos.uow import Uow
from shop_bot.services.errors import Notice
from shop_bot.services.lifetime import utc_now
from tests.handlers.direct_messaging import Panel, labels, packed


@pytest.fixture
async def panel(uow: Uow, sessionmaker: async_sessionmaker) -> AsyncIterator[Panel]:
    panel = Panel(uow, sessionmaker)
    yield panel
    await panel.close()


async def _code(panel: Panel, code: str = "SALE", **fields: object) -> PromoCode:
    values: dict[str, object] = {
        "code": code,
        "percent": 25,
        "scopes": ["video"],
        "active": True,
        "uses": 0,
        "max_uses": None,
        "per_user": None,
    }
    promo = PromoCode(**(values | fields))
    panel.ctx.uow.add(promo)
    await panel.ctx.uow.flush()
    return promo


async def _typed(panel: Panel, text: str) -> None:
    await on_field(panel.message(text), panel.ctx, await panel.input_payload())


async def test_the_main_screen_counts_active_and_other_codes(panel: Panel) -> None:
    await _code(panel, "ON")
    await _code(panel, "OFF", active=False)
    await _code(panel, "OLD", expires_at=utc_now() - timedelta(days=1))
    main = await promo_section(panel.ctx, packed("promo"))
    assert {"➕ Создать", "🟢 Активные (1)", "⚪️ Выключенные / истёкшие (2)"} <= set(labels(main))
    active = await promo_section(panel.ctx, packed("promo", "act"))
    assert active.text == "🟢 Активные промокоды: 1." and "ON · 25% · 0/∞" in labels(active)
    other = await promo_section(panel.ctx, packed("promo", "off"))
    assert "⏸ OFF · 25% · 0/∞" in labels(other) and "⌛ OLD · 25% · 0/∞" in labels(other)


async def test_an_empty_list_says_so(panel: Panel) -> None:
    empty = await promo_section(panel.ctx, packed("promo", "act"))
    assert empty.text == "🟢 Активные промокоды: пока нет."


async def test_the_card_switches_on_and_off_and_a_hidden_code_is_not_found(panel: Panel) -> None:
    promo = await _code(panel)
    card = await promo_section(panel.ctx, packed("promo", "item", promo.id))
    assert "🏷 Промокод SALE" in card.text and "Статус: 🟢 активен" in card.text
    off = await promo_section(panel.ctx, packed("promo", "toggle", promo.id))
    assert "Статус: ⏸ выключен" in off.text and "▶️ Включить" in labels(off)
    with pytest.raises(Notice, match="Промокод не найден."):
        await promo_section(panel.ctx, packed("promo", "item", 9999))
    private = await _code(panel, "MINE", owner_id=1)
    with pytest.raises(Notice, match="Промокод не найден."):
        await promo_section(panel.ctx, packed("promo", "item", private.id))


async def test_the_users_of_a_code_are_listed_with_a_pager(panel: Panel) -> None:
    promo = await _code(panel)
    uow = panel.ctx.uow
    empty = await promo_section(panel.ctx, packed("promo", "who", promo.id))
    assert "👥 0" in empty.text and "👤 Пока никого." in empty.text
    for n in range(17):
        await uow.users.touch(7000 + n, f"u{n}", f"Имя {n}", None)
        uow.add(PromoUse(promo_id=promo.id, user_id=7000 + n))
    await uow.flush()
    first = await promo_section(panel.ctx, packed("promo", "who", promo.id))
    assert "👥 17" in first.text and "1 / 2" in labels(first) and "@u16" in first.text


async def test_deleting_a_code_asks_then_removes_it(panel: Panel) -> None:
    promo = await _code(panel)
    ask = await promo_section(panel.ctx, packed("promo", "del", promo.id))
    assert ask.text.startswith("Удалить промокод SALE?") and "Да, удалить" in labels(ask)
    main = await promo_section(panel.ctx, packed("promo", "delok", promo.id))
    assert "🟢 Активные (0)" in labels(main) and await panel.ctx.uow.promos.get(promo.id) is None


async def test_the_wizard_makes_a_code_step_by_step(panel: Panel) -> None:
    first = await wizard_section(panel.ctx, packed("promow", "new"))
    assert first.text.startswith("Шаг 1 из 6.") and "🎲 Сгенерировать" in labels(first)
    await _typed(panel, "summer-1")
    assert (await panel.ctx.get("promo_draft"))["code"] == "SUMMER-1"
    percent = await wizard_section(panel.ctx, packed("promow", "set", value="percent=25"))
    assert percent.text.startswith("Шаг 3 из 6.") and "✅ Готово" not in labels(percent)
    scopes = await wizard_section(panel.ctx, packed("promow", "scope", value="full_access"))
    assert "▫️ 💎 Полный доступ" in labels(scopes)
    await wizard_section(panel.ctx, packed("promow", "scope", value="full_access"))
    await wizard_section(panel.ctx, packed("promow", "scopes_ok"))
    await wizard_section(panel.ctx, packed("promow", "set", value="uses=10"))
    await wizard_section(panel.ctx, packed("promow", "set", value="per_user=inf"))
    summary = await wizard_section(panel.ctx, packed("promow", "set", value="expiry=7"))
    assert "Код: SUMMER-1" in summary.text and "✅ Создать" in labels(summary)
    done = await wizard_section(panel.ctx, packed("promow", "create"))
    assert "🏷 Промокод SUMMER-1" in done.text
    stored = await panel.ctx.uow.promos.by_code("SUMMER-1")
    assert stored is not None and (stored.percent, stored.max_uses) == (25, 10)
    assert stored.per_user is None and stored.expires_at is not None
    assert await panel.ctx.get("promo_draft") is None


async def test_a_generated_code_fills_the_draft_and_cancel_drops_it(panel: Panel) -> None:
    await wizard_section(panel.ctx, packed("promow", "new"))
    after = await wizard_section(panel.ctx, packed("promow", "gen"))
    assert after.text.startswith("Шаг 2 из 6.")
    assert (await panel.ctx.get("promo_draft"))["code"]
    main = await wizard_section(panel.ctx, packed("promow", "cancel"))
    assert "➕ Создать" in labels(main) and await panel.ctx.get("promo_draft") is None


async def test_creating_without_the_terms_or_with_a_taken_code_is_refused(panel: Panel) -> None:
    await wizard_section(panel.ctx, packed("promow", "new"))
    with pytest.raises(Notice, match="Мастер устарел"):
        await wizard_section(panel.ctx, packed("promow", "create"))
    await panel.ctx.put(promo_draft={"code": "NEW", "percent": 10, "scopes": []})
    with pytest.raises(Notice, match="Выберите хотя бы один раздел."):
        await wizard_section(panel.ctx, packed("promow", "scopes_ok"))
    await _code(panel, "TAKEN")
    await panel.ctx.put(promo_draft={"code": "TAKEN", "percent": 10, "scopes": ["video"]})
    with pytest.raises(Notice, match="Такой промокод уже есть."):
        await wizard_section(panel.ctx, packed("promow", "create"))


async def test_a_typed_code_is_checked(panel: Panel) -> None:
    await _code(panel, "TAKEN")
    await wizard_section(panel.ctx, packed("promow", "new"))
    with pytest.raises(Notice, match="Код — от 3 до 32 знаков"):
        await _typed(panel, "x")
    with pytest.raises(Notice, match="Такой промокод уже есть."):
        await _typed(panel, "taken")


async def test_the_terms_of_an_existing_code_are_edited_in_place(panel: Panel) -> None:
    promo = await _code(panel, max_uses=5, per_user=1)
    step = await wizard_section(panel.ctx, packed("promow", "step", promo.id, "percent"))
    assert step.text.startswith("Какая скидка?")
    card = await wizard_section(panel.ctx, packed("promow", "set", promo.id, "percent=50"))
    assert promo.percent == 50 and "🏷 Промокод SALE" in card.text
    ask = await wizard_section(panel.ctx, packed("promow", "ask", promo.id, "uses"))
    assert ask.text.startswith("Пришлите, сколько раз")
    per_user = await _typed_after_ask(panel)
    assert promo.max_uses == 20 and per_user.text.startswith("Сколько раз его может")
    await wizard_section(panel.ctx, packed("promow", "set", promo.id, "expiry=30"))
    assert promo.expires_at is not None
    await wizard_section(panel.ctx, packed("promow", "set", promo.id, "expiry=none"))
    assert promo.expires_at is None
    toggled = await wizard_section(panel.ctx, packed("promow", "scope", promo.id, "full_access"))
    assert sorted(promo.scopes) == ["full_access", "video"]
    assert "▫️ 🍀 Попытки в играх" in labels(toggled)


async def _typed_after_ask(panel: Panel):
    await _typed(panel, "20")
    return await wizard_section(
        panel.ctx,
        packed("promow", "step", (await panel.ctx.uow.promos.by_code("SALE")).id, "per_user"),
    )


async def test_wrong_wizard_buttons_are_refused(panel: Panel) -> None:
    await wizard_section(panel.ctx, packed("promow", "new"))
    for action, value, hint in [
        ("scope", "nope", "Такого раздела нет."),
        ("ask", "code", "Нечего вводить."),
        ("set", "code=abc", "Это значение так не задаётся."),
        ("step", "nope", "Шага нет."),
        ("set", "percent=500", "Скидка: целое число от 1 до 100."),
    ]:
        with pytest.raises(Notice, match=hint):
            await wizard_section(panel.ctx, packed("promow", action, value=value))
    with pytest.raises(Notice, match="Промокод не найден."):
        await wizard_section(panel.ctx, packed("promow", "step", 9999, "percent"))
