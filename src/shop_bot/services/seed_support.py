"""Editable default screens for the persistent support conversation."""

from shop_bot.services.seed_buttons import b, back

BACK = back("⬅️ К переписке", "sys:support")
SUPPORT_SCREENS: dict[str, dict] = {
    "support": {
        "title": "Поддержка",
        "text": "💬 Поддержка\n\nЗдесь можно задать вопрос. Ответ придёт в этот бот, а переписка сохранится в этом разделе.",
        "rows": [
            [b("✍️ Задать вопрос", "sys:support_write")],
            [b("📜 История", "sys:support_history")],
            [b("Сообщения", "slot:support_entries")],
            [b("🔄 Обновить", "sys:support")],
            [back("🏠 Главное меню", "screen:main")],
        ],
    },
    "support_write": {
        "title": "Поддержка: задать вопрос",
        "text": "Напишите вопрос. Можно отправить несколько сообщений, фото, видео или файл. Когда закончите, нажмите «Готово».\n\nОтправленные сообщения сохраняются в поддержке. Исправление можно отправить следующим сообщением.",
        "rows": [[b("✅ Готово", "sys:support")], [back("Отмена", "sys:support")]],
    },
    "support_sent": {
        "title": "Поддержка: сообщение принято",
        "text": "✅ Сообщение сохранено и передано в поддержку. Можно отправить ещё сообщение или нажать «Готово».",
        "rows": [[b("✅ Готово", "sys:support")], [BACK]],
    },
    "support_history": {
        "title": "Поддержка: история",
        "text": "📜 Переписка с поддержкой",
        "rows": [
            [b("Сообщения", "slot:support_entries")],
            [b("Листание", "slot:support_pages")],
            [b("✍️ Задать вопрос", "sys:support_write")],
            [BACK],
        ],
    },
    "support_entry": {
        "title": "Поддержка: сообщение",
        "text": "💬 Сообщение переписки",
        "rows": [[b("Содержимое", "slot:support_content")], [BACK]],
    },
    "support_switch": {
        "title": "Поддержка: переключение ввода",
        "text": "Сейчас вы вводите данные в другом разделе. Перейти в поддержку? Предыдущий ввод будет завершён. Уже выполненные действия сохранятся.",
        "rows": [
            [b("Перейти в поддержку", "sys:support_confirm")],
            [back("Остаться", "sys:support_stay")],
        ],
    },
    "support_stay": {
        "title": "Поддержка: продолжить ввод",
        "text": "Вы остались в предыдущем разделе. Продолжите ввод или нажмите /cancel, чтобы выйти.",
        "rows": [],
    },
    "support_error": {
        "title": "Поддержка: ошибка",
        "text": "Сообщение не принято. Исправьте его и отправьте ещё раз.",
        "rows": [[b("✅ Готово", "sys:support")], [BACK]],
    },
}
