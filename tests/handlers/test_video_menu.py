"""«🎬 Купить видео» is two-level: the chooser, the regular catalog and the premium screen."""

from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.repos.uow import Uow
from tests.handlers.harness import Chatter

CHOOSER = "Выберите, какое видео вы хотите."
EMPTY = "Премиум-видео раскуплены. Ожидайте пополнения эксклюзива."
CATALOG = (
    "🎬 Купить видео\n\nВ нашем архиве 5000+ уникальных видео.\n\n"
    "Выдача: сразу после успешной оплаты\n\nВыберите количество:"
)  # «Купили за месяц» and «В наличии» stay out until the owner sets them


async def _stock(maker: async_sessionmaker) -> None:
    async with maker() as session:
        await Uow(session).videos.add_links([f"https://mega.nz/file/v{n}#key" for n in range(3)])
        await session.commit()


async def _menu(client: Chatter) -> None:
    await client.say("/start")
    await client.tap("🎬 Купить видео")


async def test_the_chooser_offers_regular_and_premium_and_a_way_home(client: Chatter) -> None:
    await _menu(client)
    assert client.text() == CHOOSER
    assert client.buttons() == ["Обычное видео", "Премиум видео", "Назад"]
    styles = [button.style for row in client.markup().inline_keyboard for button in row]
    assert styles == [None, "success", "danger"]
    await client.press("Назад")
    assert client.text().startswith("Выберите раздел в меню внизу.")


async def test_the_chooser_is_there_even_with_an_empty_archive(client: Chatter) -> None:
    await _menu(client)
    assert client.buttons() == ["Обычное видео", "Премиум видео", "Назад"]


async def test_regular_opens_the_catalog_and_back_returns_to_the_chooser(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _stock(sessionmaker)
    await _menu(client)
    await client.press("Обычное видео")
    assert client.text() == CATALOG
    assert client.buttons() == ["1 видео", "2 видео", "5 видео", "✍️ Своё количество", "Назад"]
    await client.press("Назад")
    assert client.text() == CHOOSER


async def test_coming_soon_belongs_to_the_regular_branch(client: Chatter) -> None:
    await _menu(client)
    await client.press("Обычное видео")
    assert "Скоро будет" in client.text() and client.buttons() == ["Назад"]
    await client.press("Назад")
    assert client.text() == CHOOSER


async def test_premium_says_it_is_sold_out_and_back_returns_to_the_chooser(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _stock(sessionmaker)  # regular videos do not make premium appear
    await _menu(client)
    await client.press("Премиум видео")
    assert client.text() == EMPTY
    assert client.buttons() == ["Назад"]
    assert client.markup().inline_keyboard[0][0].style == "danger"
    await client.press("Назад")
    assert client.text() == CHOOSER


async def test_the_custom_count_goes_back_to_the_regular_catalog(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _stock(sessionmaker)
    await _menu(client)
    await client.press("Обычное видео")
    await client.press("✍️ Своё количество")
    await client.press("Назад")
    assert client.text() == CATALOG


async def test_an_old_button_to_the_videos_opens_the_chooser(client: Chatter) -> None:
    await client.say("/start")
    await client.press_data("s:videos:0")
    assert client.text() == CHOOSER
    await client.press_data("n:videos")
    assert client.text() == CHOOSER


async def test_the_owner_edits_the_new_screens_and_opens_them_as_a_client(
    admin: Chatter, client: Chatter
) -> None:
    await admin.say("/admin")
    await admin.press("🎨 Тексты и кнопки")
    await admin.press("Видео: премиум раскуплен")
    await admin.press("👁 Открыть как клиент")
    assert admin.text() == EMPTY
    await admin.press("✏️ Текст")
    await admin.say("Скоро новинки!")
    await admin.press("✅ Сохранить")
    await _menu(client)
    await client.press("Премиум видео")
    assert client.text() == "Скоро новинки!"
    await admin.say("/admin")
    await admin.press("🎨 Тексты и кнопки")
    await admin.press("Видео: обычное")
    await admin.press("👁 Открыть как клиент")
    assert "Скоро будет" in admin.text()  # the regular view, nothing in stock yet
    await admin.say("/admin")
    await admin.press("🎨 Тексты и кнопки")
    await admin.press("Купить видео")
    await admin.press("👁 Открыть как клиент")
    assert admin.text() == CHOOSER
