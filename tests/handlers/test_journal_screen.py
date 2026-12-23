"""«👮 Админы › 📒 Журнал»: the main admin reads what the admins did, the newest first."""

from datetime import datetime, timedelta

import pytest
from aiogram import Bot
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.admin_actions import AdminAction
from shop_bot.db.models.shop import User
from shop_bot.handlers.admin.common import adm
from shop_bot.services.entities import utf16_len
from tests.handlers.harness import ADMIN_ID, TEST_TOKEN, Chatter, RecordingSession

HELPER, NAMELESS = 77, 78
AT = datetime(2026, 12, 23, 11, 5)  # UTC: 14:05 in Moscow


@pytest.fixture
def config() -> Settings:
    return Settings(bot_token=TEST_TOKEN, admin_ids=(ADMIN_ID, HELPER))


async def _rows(maker: async_sessionmaker, *rows: AdminAction) -> None:
    async with maker() as session:
        session.add(User(id=HELPER, first_name="<b>Ира</b> & Ко"))
        session.add_all(rows)
        await session.commit()


def _row(n: int, admin_id: int = HELPER, action: str = "ban", **fields: str) -> AdminAction:
    at = AT + timedelta(minutes=n)
    return AdminAction(at=at, admin_id=admin_id, action=action, **{"target": f"№{n}", **fields})


async def _open(admin: Chatter) -> None:
    await admin.say("/admin")
    for button in ("⚙️ Настройки", "👮 Админы", "📒 Журнал"):
        await admin.press(button)


async def test_the_main_admin_reads_plain_words(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    price = {"target": "Цена видео", "before": "$1", "after": "$1.20"}
    await _rows(
        sessionmaker,
        _row(0, action="setting", **price),
        _row(1, NAMELESS, target="A<B&C"),
        _row(2, action="backup", target=""),
        _row(3, action="tariff_edit", target="«Всё»: ссылка", after="изменено"),
    )
    await _open(admin)
    assert admin.text().split("\n\n")[1].splitlines() == [
        "23.12 14:08 · <b>Ира</b> & Ко · изменён тариф: «Всё»: ссылка: изменено",
        "23.12 14:07 · <b>Ира</b> & Ко · скачана копия базы",
        f"23.12 14:06 · id {NAMELESS} · заблокирован: A<B&C",
        "23.12 14:05 · <b>Ира</b> & Ко · настройка: Цена видео: $1 → $1.20",
    ]
    html = admin.rich()  # where a screen goes as markup, the names are escaped
    assert html is None or "<b>Ира</b>" not in html
    sent = [c for c in admin.session.calls if "Журнал:" in (getattr(c, "text", "") or "")]
    assert all(getattr(c, "parse_mode", None) is None for c in sent)


async def test_an_empty_journal_says_so(admin: Chatter) -> None:
    await _open(admin)
    assert "Пока пусто." in admin.text()
    await admin.press("⬅️ К админам")
    assert "👮 Админы" in admin.text()


async def test_another_admin_is_refused(dp, bot: Bot, sessionmaker: async_sessionmaker) -> None:
    await _rows(sessionmaker, _row(1))
    assert isinstance(bot.session, RecordingSession)
    helper = Chatter(dp, bot, bot.session, HELPER)
    await helper.say("/admin")
    await helper.press_data(adm("admins", "journal"))
    assert helper.alerts()[-1] == "Админов добавляет и удаляет только главный админ."
    assert "№1" not in helper.text()


async def test_fifteen_rows_a_page_the_newest_first(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _rows(sessionmaker, *(_row(n) for n in range(1, 32)))
    await _open(admin)

    def shown() -> list[int]:
        return [int(line.split("№")[1]) for line in admin.text().splitlines() if "№" in line]

    assert shown() == list(range(31, 16, -1))
    await admin.press("▶️")
    assert shown() == list(range(16, 1, -1))
    await admin.press("▶️")
    assert shown() == [1]
    await admin.press("▶️")  # the last page stays
    assert shown() == [1]
    await admin.press_data(adm("admins", "journal", page=99))  # an old button
    assert shown() == [1]


async def test_a_page_of_the_longest_rows_fits_into_a_message(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    long = {"target": "🎁" * 100, "before": "🎁" * 80, "after": "🎁" * 80}
    await _rows(sessionmaker, *(_row(n, action="payout_back", **long) for n in range(15)))
    await _open(admin)
    assert admin.text().count("payout") == 0 and admin.text().count(" → ") == 15
    assert utf16_len(admin.text()) <= 4096
