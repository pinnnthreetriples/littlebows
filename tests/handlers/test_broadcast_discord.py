"""The admin's one-off broadcast reaches Discord users too: text, photo and language variants."""

import asyncio
from collections.abc import Iterator

import pytest
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.shop import User
from shop_bot.services import messenger
from tests.handlers.harness import Chatter
from tests.unit.discord_ui.pay_fakes import FakeSender

DC = 1076926540429926470
DC_GERMAN = DC + 1


@pytest.fixture
def sender() -> Iterator[FakeSender]:
    fake = FakeSender()
    messenger.set_discord(fake)
    yield fake
    messenger.set_discord(None)


async def _discord_users(maker: async_sessionmaker) -> None:
    async with maker() as session:
        session.add(User(id=DC, first_name="a", lang="ru", platform="dc"))
        session.add(User(id=DC_GERMAN, first_name="b", lang="de", platform="dc"))
        await session.commit()


async def _launch(admin: Chatter) -> None:
    await admin.press("🚀 Отправить всем")
    await admin.press("Да, отправить")
    for _ in range(100):  # the broadcast runs in the background
        await asyncio.sleep(0.05)
        if any("Рассылка завершена" in (getattr(c, "text", "") or "") for c in admin.session.calls):
            break


async def test_discord_users_get_the_text_in_their_language(
    admin: Chatter, sessionmaker: async_sessionmaker, sender: FakeSender
) -> None:
    await _discord_users(sessionmaker)
    await admin.say("/admin")
    await admin.press("📣 Рассылка")
    await admin.press("📨 Разовая рассылка")
    await admin.say("Скидка 20%", message_id=501)
    await admin.press("🌐 Текст на другом языке")
    await admin.press("🇩🇪 Deutsch")
    await admin.say("20% Rabatt", message_id=502)
    await _launch(admin)
    assert {uid: screen.text for uid, screen in sender.sent} == {
        DC: "Скидка 20%",
        DC_GERMAN: "20% Rabatt",
    }
    assert "Доставлено: 2" in " ".join(getattr(c, "text", "") or "" for c in admin.session.calls)


async def test_a_photo_broadcast_goes_to_discord_through_the_photo_bridge(
    admin: Chatter, sessionmaker: async_sessionmaker, sender: FakeSender
) -> None:
    await _discord_users(sessionmaker)
    await admin.say("/admin")
    await admin.press("📣 Рассылка")
    await admin.press("📨 Разовая рассылка")
    await admin.send_photo("AgACfile")
    await _launch(admin)
    assert {screen.photo for _, screen in sender.sent} == {"AgACfile"}
