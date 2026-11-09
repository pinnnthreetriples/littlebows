import asyncio

from tests.handlers.harness import Chatter


async def test_broadcast_reaches_audience(admin: Chatter, client: Chatter) -> None:
    await client.say("/start")
    await admin.say("/admin")
    await admin.press("📣 Рассылка")
    await admin.press("📨 Разовая рассылка")
    await admin.say("Скидка 20% до воскресенья")
    await admin.press("🔗 Кнопки-ссылки")
    await admin.press("✏️ Своя ссылка")
    await admin.say("Подробнее | https://example.com")
    await admin.press("Готово")
    assert "🔗 Кнопки: Подробнее" in admin.text()
    await admin.press("🚀 Отправить всем (1)")
    await admin.press("Да, отправить")
    reports: list[str] = []
    for _ in range(20):
        await asyncio.sleep(0.05)
        reports = [
            c.text or ""
            for c in admin.session.calls
            if type(c).__name__ in {"SendMessage", "EditMessageText"}
        ]
        if any("Рассылка завершена" in t for t in reports):
            break
    copies = [
        c
        for c in admin.session.calls
        if type(c).__name__ == "CopyMessage" and c.chat_id == client.user_id
    ]
    assert len(copies) == 1
    assert copies[0].reply_markup is not None
    assert any("Доставлено: 1" in t for t in reports)


def _typed_deletes(admin: Chatter) -> int:
    return sum(
        type(c).__name__ == "DeleteMessage" and c.message_id == 1 for c in admin.session.calls
    )


async def test_broadcast_draft_is_kept_until_sent(admin: Chatter, client: Chatter) -> None:
    await client.say("/start")
    await admin.say("/admin")
    await admin.press("📣 Рассылка")
    await admin.press("📨 Разовая рассылка")
    before = _typed_deletes(admin)
    await admin.say("Скидка 20% до воскресенья")
    assert _typed_deletes(admin) == before
    assert not [c for c in admin.session.calls if type(c).__name__ == "CopyMessage"]
    await admin.press("🚀 Отправить всем (1)")
    await admin.press("Да, отправить")
    for _ in range(20):
        await asyncio.sleep(0.05)
        if _typed_deletes(admin) > before:
            break
    assert _typed_deletes(admin) == before + 1
    assert "Доставлено: 1" in admin.text() or "Рассылка" in admin.text()


async def test_broadcast_draft_is_removed_on_cancel(admin: Chatter) -> None:
    await admin.say("/admin")
    await admin.press("📣 Рассылка")
    await admin.press("📨 Разовая рассылка")
    await admin.say("Черновик")
    before = _typed_deletes(admin)
    await admin.press("Отмена")
    assert _typed_deletes(admin) == before + 1
    assert "📨 Разовая рассылка" in admin.buttons()  # back in the broadcast menu
