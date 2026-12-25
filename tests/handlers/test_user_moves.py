"""«📒 Попытки и ключи» of a user's card: the ledger of his tries and keys for the admin."""

from datetime import datetime, timedelta

import pytest
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.room import BONUS, BOUGHT, KEY, TRY_KEY_KINDS, TryKeyMove
from shop_bot.handlers.admin.user_moves import NOUNS, REASONS
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.services.identity import GUEST_MAX
from tests.handlers.harness import USER_ID, Chatter

BUTTON = "📒 Попытки и ключи"
AT = datetime(2026, 12, 24, 15, 49)  # UTC; 18:49 in Moscow


async def _moves(maker: async_sessionmaker, *rows: tuple[str, int, str, int | None]) -> None:
    """The player's rows, the oldest first, a minute apart, the last one at AT."""
    async with maker() as session:
        for ago, (what, amount, kind, ref) in zip(range(len(rows))[::-1], rows, strict=True):
            at = AT - timedelta(minutes=ago)
            values = {"what": what, "amount": amount, "kind": kind, "ref": ref, "created_at": at}
            session.add(TryKeyMove(user_id=USER_ID, **values))
            await session.flush()
        await session.commit()


async def _open(admin: Chatter, client: Chatter) -> None:
    await client.say("/start")
    await admin.say("/admin")
    await admin.press("👥 Пользователи")
    await admin.press("Тест · @tester")


async def test_the_card_tells_the_keys_and_an_empty_ledger_says_so(
    admin: Chatter, client: Chatter
) -> None:
    await _open(admin, client)
    assert "🔑 Ключей: 0" in admin.text()
    await admin.press(BUTTON)
    assert admin.text() == "📒 Попытки и ключи Тест · записей: 0\n\nПока пусто."
    await admin.press("⬅️ К карточке")
    assert admin.text().startswith("👤 Тест")


async def test_every_move_is_told_in_words_newest_first(
    admin: Chatter, client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _open(admin, client)
    await _moves(
        sessionmaker,
        (BOUGHT, 5, "opening", None),
        (BOUGHT, 10, "buy", 12),
        (BOUGHT, -2, "refund", 12),
        (BOUGHT, -1, "play", 3),
        (BONUS, 2, "prize", 3),
        (BONUS, -21, "guest", None),
        (KEY, 5, "deck", 4),
        (KEY, 1, "deck", 5),
    )
    await admin.press(BUTTON)
    assert admin.text().startswith("📒 Попытки и ключи Тест · записей: 8\n")
    assert admin.text().splitlines()[3:] == [
        "24.12.2026 18:49 · +1 🔑 ключ · продал видео",
        "24.12.2026 18:48 · +5 🔑 ключей · продал видео",
        "24.12.2026 18:47 · −21 🍀 бонусная попытка · осталось в гостевом аккаунте сайта",
        "24.12.2026 18:46 · +2 🍀 бонусные попытки · выигрыш в игре",
        "24.12.2026 18:45 · −1 🍀 купленная попытка · игра",
        "24.12.2026 18:44 · −2 🍀 купленные попытки · возврат оплаты, счёт №12",
        "24.12.2026 18:43 · +10 🍀 купленных попыток · покупка, счёт №12",
        "24.12.2026 18:42 · +5 🍀 купленных попыток · остаток на начало журнала",
    ]


async def test_a_long_ledger_comes_in_pages(
    admin: Chatter, client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _open(admin, client)
    await _moves(sessionmaker, *((KEY, n, "deck", None) for n in range(1, 32)))

    def amounts() -> list[int]:
        return [int(line.split("+")[1].split()[0]) for line in admin.text().splitlines()[3:]]

    await admin.press(BUTTON)
    assert "1 / 3" in admin.buttons() and amounts() == list(range(31, 16, -1))
    await admin.press("▶️")
    assert "2 / 3" in admin.buttons() and amounts() == list(range(16, 1, -1))
    await admin.press("▶️")
    assert "3 / 3" in admin.buttons() and amounts() == [1]
    await admin.press("◀️")
    assert "2 / 3" in admin.buttons()
    await admin.press_data(AdmCb(section="users", action="moves", item_id=USER_ID, page=99).pack())
    assert "3 / 3" in admin.buttons()  # an old button past the end


async def test_a_client_never_sees_it(client: Chatter) -> None:
    await client.say("/start")
    await client.press_data(AdmCb(section="users", action="moves", item_id=USER_ID).pack())
    assert client.alerts()[-1].startswith("Эта кнопка устарела")


def test_every_kind_has_its_words() -> None:
    assert set(REASONS) == set(TRY_KEY_KINDS) and set(NOUNS) == {KEY, BOUGHT, BONUS}


@pytest.mark.parametrize("page", [1, 99_999])
def test_the_button_fits_telegrams_64_bytes(page: int) -> None:
    data = AdmCb(section="users", action="moves", item_id=GUEST_MAX, page=page).pack()
    assert len(data.encode()) <= 64
