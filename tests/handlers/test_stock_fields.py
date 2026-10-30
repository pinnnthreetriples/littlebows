from aiogram.types import MessageEntity
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.handlers.admin.common import adm
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.repos.uow import Uow
from shop_bot.services.entities import utf16_len
from shop_bot.services.limits import TEXT_LIMIT
from tests.handlers.harness import MESSAGE_METHODS, USER_ID, Chatter

EMOJI_ID = "5368324170671202286"
PHONE_ID = "5368324170671202287"
TEMPLATE = "🆔 Телефон\n🔑 Логин"
PHONE_EMOJI = {"type": "custom_emoji", "offset": 0, "length": 2, "custom_emoji_id": PHONE_ID}
FIELDS = [{"name": "🆔 Телефон", "entities": [PHONE_EMOJI]}, {"name": "Логин", "entities": []}]


def _emoji(offset: int, emoji_id: str, length: int = 2) -> MessageEntity:
    return MessageEntity(
        type="custom_emoji", offset=offset, length=length, custom_emoji_id=emoji_id
    )


def _sent_entities(chatter: Chatter) -> list[MessageEntity]:
    sent = [c for c in chatter.session.calls if type(c).__name__ in MESSAGE_METHODS]
    return list(getattr(sent[-1], "entities", None) or [])


def _to_screen(chatter: Chatter) -> list[MessageEntity]:
    """A typed answer leaves a note under the screen; the screen is the last message with
    buttons. The chat looks at it again (as the admin does) and its entities come back."""
    sent = [c for c in chatter.session.calls if type(c).__name__ in MESSAGE_METHODS]
    screen = next(c for c in reversed(sent) if getattr(c, "reply_markup", None))
    chatter.last = chatter.session._message_for(screen)
    assert chatter.buttons(), "the screen has buttons"
    return list(getattr(screen, "entities", None) or [])


def _slice(text: str, entity: MessageEntity) -> str:
    units = text.encode("utf-16-le")
    return units[entity.offset * 2 : (entity.offset + entity.length) * 2].decode("utf-16-le")


def _replies(chatter: Chatter) -> str:
    return "\n".join(
        c.text or "" for c in chatter.session.calls if type(c).__name__ == "SendMessage"
    )


async def _open_stock(admin: Chatter) -> None:
    await admin.say("/admin")
    await admin.press("📦 Товары")
    await admin.press("Товар 2")
    await admin.press("📦 Склад")


async def _set_template(maker: async_sessionmaker, fields: list[dict]) -> None:
    async with maker() as session:
        uow = Uow(session)
        product = await uow.catalog.product(2)
        assert product is not None
        product.stock_fields = fields
        await uow.commit()


async def test_all_lines_rejected_adds_nothing(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _set_template(
        sessionmaker, [{"name": "A", "entities": []}, {"name": "B", "entities": []}]
    )
    await _open_stock(admin)
    await admin.press("➕ Добавить единицы")
    await admin.say("one\ntwo:three:four")
    assert "№1, №2" in _replies(admin)
    async with sessionmaker() as session:
        uow = Uow(session)
        product = await uow.catalog.product(2)
        assert product is not None and product.delivery == "manual"
        assert await uow.catalog.stock_left(2) == 0


async def test_stock_title_carries_product_name_entities(admin: Chatter) -> None:
    await admin.say("/admin")
    await admin.press("📦 Товары")
    await admin.press("Товар 2")
    await admin.press("✏️ Название")
    await admin.say("🇷🇺 Госуслуги", entities=[_emoji(0, EMOJI_ID, 4)])
    await admin.press("📦 Склад")
    assert admin.text().startswith("📦 Склад «🇷🇺 Госуслуги»: 0 шт.")
    emoji = next(e for e in _sent_entities(admin) if e.type == "custom_emoji")
    assert (emoji.custom_emoji_id, emoji.offset, emoji.length) == (EMOJI_ID, 10, 4)


async def test_buyer_sees_templated_unit_and_order_keeps_snapshot(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await client.say("/start")
    async with sessionmaker() as session:
        uow = Uow(session)
        product, user = await uow.catalog.product(3), await uow.users.get(USER_ID)
        assert product is not None and user is not None
        await uow.catalog.clear_stock(3)
        await uow.catalog.add_stock(3, ["+7900:vasya"])
        product.stock_fields = FIELDS
        user.balance_cents = 1000
        await uow.commit()
    await client.press("🛍 Каталог товаров")
    await client.press("Товар 3")
    await client.press("🛒 Купить")
    await client.press("✅ Оплатить с баланса")
    assert "Товар 1\n🆔 Телефон: +7900\nЛогин: vasya" in client.text()
    sent = _sent_entities(client)
    code = [_slice(client.text(), e) for e in sent if e.type == "code"]
    assert code == ["+7900", "vasya"]
    assert [e.custom_emoji_id for e in sent if e.type == "custom_emoji"] == [PHONE_ID]
    async with sessionmaker() as session:
        uow = Uow(session)
        product, order = await uow.catalog.product(3), await uow.orders.get(1)
        assert product is not None and order is not None
        product.stock_fields = []
        await uow.commit()
    assert order.stock_fields == FIELDS
    await client.press("📜 История заказов")
    await client.press("№1")
    assert "Товар 1\n🆔 Телефон: +7900\nЛогин: vasya" in client.text()


async def test_long_preview_drops_trailing_units_to_fit_the_limit(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    fields = [{"name": f"{n:02} " + "Я" * 61, "entities": []} for n in range(20)]
    unit = ":".join("v" * 40 for _ in fields)
    async with sessionmaker() as session:
        uow = Uow(session)
        product = await uow.catalog.product(2)
        assert product is not None
        product.stock_fields, product.delivery = fields, "auto"
        await uow.catalog.add_stock(2, [unit] * 7)
        await uow.commit()
    await _open_stock(admin)
    text = admin.text()
    assert utf16_len(text) <= TEXT_LIMIT
    assert "\nТовар 1\n" in text and "Товар 5" not in text
    shown = text.count("\nТовар ")
    assert text.endswith(f"… ещё {5 - shown} не поместились, уменьшите шаблон")
    entities = _sent_entities(admin)
    assert entities and all(e.offset + e.length <= utf16_len(text) for e in entities)
    assert {_slice(text, e) for e in entities if e.type == "code"} == {"v" * 40}


async def _add_units(maker: async_sessionmaker, count: int) -> None:
    async with maker() as session:
        uow = Uow(session)
        await uow.catalog.add_stock(2, [f"k{n}" for n in range(1, count + 1)])
        await uow.commit()


def _shown(text: str) -> list[str]:
    return [line for line in text.split("\n") if line.startswith(("Товар ", "• "))]


async def test_stock_pages_five_units_each_with_continuous_numbering(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _set_template(sessionmaker, [{"name": "Ключ", "entities": []}])
    await _add_units(sessionmaker, 12)
    await _open_stock(admin)
    assert _shown(admin.text()) == [f"Товар {n}" for n in range(1, 6)]
    assert "1 / 3" in admin.buttons() and "▶️" in admin.buttons()
    await admin.press("▶️")
    assert _shown(admin.text()) == [f"Товар {n}" for n in range(6, 11)]
    assert "Ключ: k6" in admin.text() and "2 / 3" in admin.buttons()
    await admin.press("▶️")
    assert _shown(admin.text()) == ["Товар 11", "Товар 12"]
    assert "3 / 3" in admin.buttons()
    await admin.press("▶️")
    assert _shown(admin.text())[0] == "Товар 1"


async def test_stock_pages_without_template_are_a_bullet_list(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _add_units(sessionmaker, 7)
    await _open_stock(admin)
    assert _shown(admin.text()) == [f"• k{n}" for n in range(1, 6)]
    await admin.press("▶️")
    assert _shown(admin.text()) == ["• k6", "• k7"]
    await admin.press("◀️")
    assert _shown(admin.text())[0] == "• k1"


async def test_single_page_stock_has_no_pager(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _add_units(sessionmaker, 5)
    await _open_stock(admin)
    assert "▶️" not in admin.buttons() and "◀️" not in admin.buttons()


async def test_stock_page_keeps_origin_and_is_clamped(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _add_units(sessionmaker, 12)
    await _open_stock(admin)
    await admin.press_data(adm("products", "stock", 2, page=2, value="card"))
    assert AdmCb.unpack(admin.callback_for("▶️")).value == "card"
    assert AdmCb.unpack(admin.callback_for("◀️")).value == "card"
    assert AdmCb.unpack(admin.callback_for("⬅️ Назад")).action == "view"
    await admin.press_data(adm("products", "stock", 2, page=99))
    assert _shown(admin.text()) == ["• k11", "• k12"] and "3 / 3" in admin.buttons()


async def test_admin_sets_template_uploads_stock_and_sees_units(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _open_stock(admin)
    await admin.press("🧩 Шаблон полей")
    assert "Шаблона нет" in admin.text() and "Вариант 1" in admin.text()
    await admin.press("✏️ Задать шаблон")
    await admin.say(TEMPLATE, entities=[_emoji(0, PHONE_ID), _emoji(11, EMOJI_ID)])
    shown = [e for e in _to_screen(admin) if e.type == "custom_emoji"]
    assert "1. 🆔 Телефон\n2. 🔑 Логин" in admin.text()
    assert [(e.custom_emoji_id, _slice(admin.text(), e)) for e in shown] == [
        (PHONE_ID, "🆔"),
        (EMOJI_ID, "🔑"),
    ]
    await admin.press("⬅️ Назад")
    await admin.press("➕ Добавить единицы")
    await admin.say("+7900:login1\nbroken\n+7901:login2")
    assert "Добавлено: 2 шт." in _replies(admin) and "№2" in _replies(admin)
    _to_screen(admin)
    assert "Товар 1\n🆔 Телефон: +7900\n🔑 Логин: login1" in admin.text()
    assert "Товар 2\n🆔 Телефон: +7901" in admin.text()
    assert "broken" not in admin.text()
    async with sessionmaker() as session:
        product = await Uow(session).catalog.product(2)
    assert product is not None and product.stock_fields[0]["name"] == "🆔 Телефон"


async def test_clear_template_restores_plain_preview(admin: Chatter) -> None:
    await _open_stock(admin)
    await admin.press("🧩 Шаблон полей")
    await admin.press("✏️ Задать шаблон")
    await admin.say("Телефон")
    _to_screen(admin)
    assert "1. Телефон" in admin.text()
    await admin.press("🧹 Убрать шаблон")
    assert "Шаблона нет" in admin.text()


async def test_one_line_emoji_template_labels_each_stock_part(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.catalog.add_stock(2, ["old:line"])
        await uow.commit()
    await _open_stock(admin)
    await admin.press("🧩 Шаблон полей")
    assert "«<" not in admin.text() and "Вариант 1" in admin.text()
    await admin.press("✏️ Задать шаблон")
    text = '"📞" "🔒"🛡""🗓""🤡"'
    emoji = [
        _emoji(utf16_len(text[:i]), str(n))
        for n, i in enumerate((i for i, c in enumerate(text) if c in "📞🔒🛡🗓🤡"), 1)
    ]
    await admin.say(text, entities=emoji)
    assert "Шаблон сохранён, полей: 5." in _replies(admin)
    assert "Не подходят под шаблон 1 из 1 строк на складе" in _replies(admin)
    _to_screen(admin)
    assert "Полей: 5" in admin.text() and "1. 📞\n2. 🔒" in admin.text()
    await admin.press("⬅️ Назад")
    await admin.press("➕ Добавить единицы")
    await admin.say("+7900:Login_56:ABCDEF:04.03.1956:ФАМИЛИЯ ИМЯ")
    assert "Добавлено: 1 шт." in _replies(admin)
    entities = _to_screen(admin)
    assert "Товар 2\n📞 +7900\n🔒 Login_56\n🛡 ABCDEF\n🗓 04.03.1956\n🤡 ФАМИЛИЯ ИМЯ" in admin.text()
    code = [_slice(admin.text(), e) for e in entities if e.type == "code"]
    assert code[-5:] == ["+7900", "Login_56", "ABCDEF", "04.03.1956", "ФАМИЛИЯ ИМЯ"]


async def test_adding_stock_and_leaving_template_return_to_first_page(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _add_units(sessionmaker, 12)
    await _open_stock(admin)
    await admin.press("▶️")
    await admin.press("🧩 Шаблон полей")
    await admin.press("⬅️ Назад")
    assert "1 / 3" in admin.buttons()
    await admin.press("▶️")
    await admin.press("➕ Добавить единицы")
    await admin.say("extra")
    _to_screen(admin)
    assert "1 / 3" in admin.buttons() and "13 шт." in admin.text()
    await admin.press("▶️")
    await admin.press("🧹 Очистить склад")
    assert "▶️" not in admin.buttons() and "0 шт." in admin.text()
