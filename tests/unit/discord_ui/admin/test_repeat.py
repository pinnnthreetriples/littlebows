"""«🔁 Повторяющиеся рассылки» in Discord: the wizard by modals, the card, the example."""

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


async def new_broadcast(uow: Uow, owner, text: str = "Скидка 20% до воскресенья"):
    spec = await modal(uow, owner, adm("repeat", "new"))
    assert spec.name == PREFIX + "repeat_msg.new"
    reply = await submit(uow, owner, config(), spec, text)
    assert isinstance(reply, Rendered)
    return reply, (await uow.repeat.all())[-1]


async def test_the_first_message_makes_the_broadcast_and_opens_its_message(uow: Uow) -> None:
    owner = await person(uow, OWNER)
    reply, broadcast = await new_broadcast(uow, owner)
    assert "Шаг 1 из 4" in text_of(reply) and "Скидка 20%" in text_of(reply)
    assert broadcast.step == 1 and broadcast.title == "Скидка 20% до воскресенья"
    message = (await uow.repeat.messages(broadcast.id))[0]
    assert (message.kind, message.file_id, message.entities) == ("text", None, [])
    fits_discord(reply)
    too_long = await submit(
        uow, owner, config(), await modal(uow, owner, adm("repeat", "new")), "я" * 4097
    )
    assert isinstance(too_long, Notice)


async def test_messages_are_added_replaced_translated_and_given_links(uow: Uow) -> None:
    owner, cfg = await person(uow, OWNER), config()
    _, broadcast = await new_broadcast(uow, owner)
    bid, first = broadcast.id, (await uow.repeat.messages(broadcast.id))[0]
    add = await modal(uow, owner, adm("repeat", "add", bid))
    assert add.name == PREFIX + "repeat_msg.add" and add.arg == bid
    await submit(uow, owner, cfg, add, "Второе сообщение")
    assert len(await uow.repeat.messages(bid)) == 2
    replace = await modal(uow, owner, adm("repeat", "replace", bid, value=str(first.id)))
    assert replace.inputs[0].default == "Скидка 20% до воскресенья" and replace.arg == first.id
    await submit(uow, owner, cfg, replace, "Новый текст")
    assert first.text == "Новый текст"
    variant = await modal(uow, owner, adm("repeat", "variant", bid, value=f"{first.id}-en"))
    assert variant.name == PREFIX + "repeat_msg.variant.en"
    await submit(uow, owner, cfg, variant, "New text")
    assert first.variants["en"]["text"] == "New text"
    again = await modal(uow, owner, adm("repeat", "variant", bid, value=f"{first.id}-en"))
    assert again.inputs[0].default == "New text"
    links = await modal(uow, owner, adm("repeat", "own", bid, value=str(first.id)))
    assert links.name == PREFIX + "repeat_links" and links.arg == first.id
    bad = await submit(uow, owner, cfg, links, "ссылка без текста")
    assert isinstance(bad, Notice) and "Текст | https" in bad.text
    done = await submit(uow, owner, cfg, links, "Скидка | https://example.com/sale")
    assert isinstance(done, Rendered) and first.buttons


async def test_a_message_with_a_telegram_photo_keeps_it_when_its_text_changes(uow: Uow) -> None:
    owner, cfg = await person(uow, OWNER), config()
    _, broadcast = await new_broadcast(uow, owner)
    message = (await uow.repeat.messages(broadcast.id))[0]
    message.kind, message.file_id = "photo", "AgAD"
    spec = await modal(uow, owner, adm("repeat", "replace", broadcast.id, value=str(message.id)))
    await submit(uow, owner, cfg, spec, "Подпись")
    assert (message.kind, message.file_id, message.text) == ("photo", "AgAD", "Подпись")
    too_long = await submit(uow, owner, cfg, spec, "п" * 1100)
    assert isinstance(too_long, Notice) and "до 1024" in too_long.text


async def test_the_schedule_is_typed_in_modals(uow: Uow) -> None:
    owner, cfg = await person(uow, OWNER), config()
    _, broadcast = await new_broadcast(uow, owner)
    bid = broadcast.id
    step2 = await press(uow, owner, cfg, adm("repeat", "next", bid))
    assert "Шаг 2 из 4" in text_of(step2)
    fits_discord(step2)  # type: ignore[arg-type]
    interval = await modal(uow, owner, adm("repeat", "interval", bid))
    assert interval.inputs[0].default
    await submit(uow, owner, cfg, interval, "3ч")
    assert broadcast.interval_minutes == 180 and broadcast.mode == "interval"
    await press(uow, owner, cfg, adm("repeat", "mode", bid, value="daily"))
    at = await modal(uow, owner, adm("repeat", "time", bid))
    await submit(uow, owner, cfg, at, "9:30")
    assert broadcast.at_time == "09:30"
    wrong = await submit(uow, owner, cfg, at, "25:00")
    assert isinstance(wrong, Notice)
    lang = await modal(uow, owner, adm("repeat", "ltime", bid, value="en"))
    assert lang.name == PREFIX + "repeat_ltime.en"
    await submit(uow, owner, cfg, lang, "10:00")
    assert broadcast.lang_times == {"en": "10:00"}
    await submit(uow, owner, cfg, lang, "-")
    assert broadcast.lang_times == {}


async def test_the_extras_the_example_and_the_card(uow: Uow) -> None:
    owner, cfg = await person(uow, OWNER), config()
    _, broadcast = await new_broadcast(uow, owner)
    bid = broadcast.id
    until = await modal(uow, owner, adm("repeat", "until", bid))
    await submit(uow, owner, cfg, until, "31.12.2099")
    assert broadcast.until_date is not None
    title = await modal(uow, owner, adm("repeat", "title", bid))
    assert title.inputs[0].default == broadcast.title
    await submit(uow, owner, cfg, title, "Акция недели")
    assert broadcast.title == "Акция недели"
    sample = await press(uow, owner, cfg, adm("repeat", "rtest", bid))
    assert isinstance(sample, Rendered) and "Так увидит человек" in sample.text
    assert "Скидка 20%" in sample.text and adm("repeat", "item", bid) in calls(sample)
    same = await press(uow, owner, cfg, adm("repeat", "test", bid))
    assert text_of(same) == text_of(sample)
    saved = await press(uow, owner, cfg, adm("repeat", "save", bid))
    assert isinstance(saved, Rendered) and "Акция недели" in text_of(saved)
    fits_discord(saved)
    listing = await press(uow, owner, cfg, adm("repeat"))
    assert isinstance(listing, Rendered) and "1. " in listing.text and labels(listing)[0] == "1"
    fits_discord(listing)
    switched = await press(uow, owner, cfg, adm("repeat", "toggle", bid))
    assert isinstance(switched, Rendered) and broadcast.enabled
    await press(uow, owner, cfg, adm("repeat", "toggle", bid))
    assert await press(uow, owner, cfg, adm("repeat", "del", bid)) is not None
    await press(uow, owner, cfg, adm("repeat", "delok", bid))
    assert await uow.repeat.get(bid) is None
