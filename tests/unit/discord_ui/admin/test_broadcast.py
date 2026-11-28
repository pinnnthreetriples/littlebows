"""«📣 Рассылка» in Discord: the menu, the one-off broadcast made in modals and sent."""

import asyncio

import pytest

from shop_bot.db.models.shop import User
from shop_bot.discord_ui.admin import broadcast as panel
from shop_bot.discord_ui.admin.forms import PREFIX
from shop_bot.discord_ui.reply import ModalSpec, Notice
from shop_bot.repos.uow import Uow
from shop_bot.services import messenger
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


async def draft(uow: Uow, owner, text: str = "Скидка до воскресенья!") -> Rendered:
    spec = await modal(uow, owner, adm("broadcast", "new"))
    assert spec.name == PREFIX + "broadcast_msg"
    reply = await submit(uow, owner, config(), spec, text)
    assert isinstance(reply, Rendered)
    return reply


async def test_the_menu_leads_to_the_three_kinds_of_messages(uow: Uow) -> None:
    owner = await person(uow, OWNER)
    menu = await press(uow, owner, config(), adm("broadcast"))
    assert {"📨 Разовая рассылка", "🔔 Автоуведомления"} <= set(labels(menu))
    assert any(label.startswith("🔁 Повторяющиеся") for label in labels(menu))
    assert adm("notices") in calls(menu) and adm("repeat") in calls(menu)
    fits_discord(menu)  # type: ignore[arg-type]


async def test_a_draft_is_made_from_a_text_and_set_up_with_buttons_and_languages(
    uow: Uow,
) -> None:
    owner, cfg = await person(uow, OWNER), config()
    first = await draft(uow, owner)
    assert "Черновик рассылки" in first.text and "Скидка до воскресенья!" in first.text
    assert "👁 Пример" in labels(first) and any(
        x.startswith("🚀 Отправить всем") for x in labels(first)
    )
    fits_discord(first)
    empty = await submit(uow, owner, cfg, await modal(uow, owner, adm("broadcast", "new")), "")
    assert isinstance(empty, Notice)
    picker = await press(uow, owner, cfg, adm("broadcast", "links"))
    assert "Готово" in labels(picker)  # type: ignore[arg-type]
    own = await modal(uow, owner, adm("broadcast", "own"))
    assert own.name == PREFIX + "broadcast_links"
    bad = await submit(uow, owner, cfg, own, "ссылка")
    assert isinstance(bad, Notice)
    added = await submit(uow, owner, cfg, own, "Скидка | https://example.com/sale")
    assert isinstance(added, Rendered) and "Скидка" in text_of(added)
    langs = await press(uow, owner, cfg, adm("broadcast", "langs"))
    assert adm("broadcast", "variant", 0, 1, "en") in calls(langs)
    variant = await modal(uow, owner, adm("broadcast", "variant", 0, 1, "en"))
    assert variant.name == PREFIX + "broadcast_variant.en"
    done = await submit(uow, owner, cfg, variant, "Sale until Sunday!")
    assert isinstance(done, Rendered) and "Свой текст есть для: 🇬🇧" in text_of(done)
    example = await press(uow, owner, cfg, adm("broadcast", "preview"))
    assert "Скидка до воскресенья!" in text_of(example)
    assert "⬅️ К рассылке" in labels(example)  # type: ignore[arg-type]


async def test_there_is_nothing_to_set_up_without_a_draft(uow: Uow) -> None:
    owner = await person(uow, OWNER)
    reply = await press(uow, owner, config(), adm("broadcast", "confirm"))
    assert isinstance(reply, Notice) and "Сначала пришлите" in reply.text


async def test_auto_translation_is_refused_when_it_is_off(uow: Uow) -> None:
    owner = await person(uow, OWNER)
    await draft(uow, owner)
    reply = await press(uow, owner, config(auto_translate=False), adm("broadcast", "auto"))
    assert isinstance(reply, Notice) and "Переводить нечего" in reply.text


async def test_cancel_drops_the_draft(uow: Uow) -> None:
    owner = await person(uow, OWNER)
    await draft(uow, owner)
    menu = await press(uow, owner, config(), adm("broadcast", "cancel"))
    assert "📣 Рассылка" in text_of(menu)
    assert isinstance(await press(uow, owner, config(), adm("broadcast", "send")), Notice)


async def test_the_broadcast_goes_to_everyone_in_their_language_and_a_report_comes_back(
    uow: Uow, monkeypatch: pytest.MonkeyPatch
) -> None:
    sent: list[tuple[int, str]] = []

    async def fake(_bot: object, user_id: int, screen: Rendered) -> None:
        if user_id == 3:
            raise messenger.Unreachable("blocked")
        sent.append((user_id, screen.text))

    monkeypatch.setattr(messenger, "send_screen", fake)
    monkeypatch.setattr(panel, "SEND_DELAY", 0)
    for user_id, lang in ((1, "ru"), (2, "en"), (3, "en")):
        uow.add(User(id=user_id, first_name=f"U{user_id}", lang=lang))
    await uow.flush()
    owner, cfg = await person(uow, OWNER), config()
    await draft(uow, owner)
    variant = await modal(uow, owner, adm("broadcast", "variant", 0, 1, "en"))
    await submit(uow, owner, cfg, variant, "Sale!")
    ask = await press(uow, owner, cfg, adm("broadcast", "confirm"))
    assert "Да, отправить" in labels(ask)  # type: ignore[arg-type]
    started = await press(uow, owner, cfg, adm("broadcast", "send"))
    assert "Рассылка запущена" in text_of(started)
    await asyncio.gather(*list(panel._tasks))  # noqa: SLF001
    assert (1, "Скидка до воскресенья!") in sent and (2, "Sale!") in sent
    owner_got = [text for user_id, text in sent if user_id == OWNER]
    assert owner_got[0] == "Скидка до воскресенья!"
    assert "Доставлено: 3" in owner_got[-1] and "заблокировали бота: 1" in owner_got[-1]
    assert isinstance(await press(uow, owner, cfg, adm("broadcast", "send")), Notice)
