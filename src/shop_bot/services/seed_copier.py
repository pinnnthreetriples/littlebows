"""The channel copier's screens. Bodies are HTML here and land in the database as text + entities;
what changes from task to task (channels, parameters, progress, price) is added by the handlers."""

from shop_bot.services.seed_data import BACK_SCRIPTS, b, back

CANCEL = back("❌ Отмена", "sys:channel_copier")

COPIER_SCREENS: dict[str, dict] = {
    "copier_source": {
        "title": "Копирование: шаг 1 — источник",
        "html": (
            "📥 <b>Шаг 1 из 2: Канал-источник (ОТКУДА копировать)</b>\n\n"
            "Отправьте ссылку или @username канала, <b>откуда</b> нужно скопировать посты.\n"
            "<i>(Либо просто перешлите любой пост из канала-источника сюда)</i>\n\n"
            "ℹ️ <i>Посты переносятся в хронологическом порядке (от старых к новым).</i>\n\n"
            "<i>Примеры:</i>\n"
            "• <code>@channel_source</code>\n"
            "• <code>https://t.me/channel_source</code>\n\n"
            "<i>(Ваш собственный канал, куда нужно скопировать, вы укажете на следующем шаге!)</i>"
        ),
        "rows": [[CANCEL]],
    },
    "copier_target": {
        "title": "Копирование: шаг 2 — целевой канал",
        "html": (
            "📤 <b>Шаг 2 из 2: Ваш целевой канал (КУДА копировать)</b>\n\n"
            "Отправьте ссылку, @username, ID или инвайт-ссылку канала, <b>куда</b> нужно "
            "скопировать посты.\n"
            "<i>(Либо просто перешлите любой пост из вашего канала сюда)</i>\n\n"
            "<i>Примеры:</i>\n"
            "• <code>@my_channel</code>\n"
            "• <code>https://t.me/+6JILp7JrSwdjNzcy</code>\n"
            "• <code>-1001234567890</code>\n\n"
            "⚠️ <b>Важно:</b> вы должны быть администратором этого канала. Добавьте в канал "
            "администраторами нашего бота и аккаунт-копировщик (его имя покажем ниже) с правами "
            "«Публикация сообщений» и «Удаление сообщений» — тогда сохранятся премиум-эмодзи."
        ),
        "rows": [[CANCEL]],
    },
    "copier_confirm": {
        "title": "Копирование: параметры и запуск",
        "html": "⚙️ <b>Параметры копирования:</b>",
        "rows": [
            [b("Параметры копирования", "slot:copier_options")],
            [
                b("🚀 Запустить копирование", "sys:copier_confirm_start"),
                b("🚀 Запустить за", "sys:copier_confirm_paid"),
            ],
            [CANCEL],
        ],
    },
    "copier_filter": {
        "title": "Копирование: фильтр удаления",
        "html": (
            "🎯 <b>Настройка выборочного удаления</b>\n\n"
            "Укажите даты, месяцы или номера постов для удаления:\n"
            "• <b>Месяцы:</b> <code>сентябрь 2024, декабрь</code>\n"
            "• <b>Диапазоны дат:</b> <code>01.09.2024 - 15.09.2024</code>\n"
            "• <b>Конкретные даты:</b> <code>15.10.2024</code>\n"
            "• <b>Номера постов:</b> <code>посты 12, 15, 20-25</code>\n\n"
            "<i>Можно комбинировать несколько правил (каждое с новой строки или через "
            "запятую).</i>"
        ),
        "rows": [[back("⬅️ Назад к параметрам", "sys:copier_filter_cancel")]],
    },
    "copier_filter_summary": {
        "title": "Копирование: план удаления",
        "html": "Подтвердите выбор или измените правила:",
        "rows": [
            [b("✅ Подтвердить фильтр", "sys:copier_filter_confirm")],
            [
                b("✏️ Изменить", "sys:copier_filter_edit"),
                back("❌ Отмена", "sys:copier_filter_cancel"),
            ],
        ],
    },
    "copier_started": {
        "title": "Копирование: запущено",
        "html": "🚀 <b>Копирование канала успешно запущено!</b>",
        "rows": [],
    },
    "copier_queued": {
        "title": "Копирование: задача в очереди",
        "html": "Копирование начнётся, когда освободится аккаунт-копировщик.",
        "rows": [],
    },
    "copier_status": {
        "title": "Копирование: статус задачи",
        "html": "📋 <b>Копирование канала в процессе</b>",
        "rows": [
            [
                b("🔄 Обновить статус", "sys:channel_copier", "primary"),
                b("⏹ Остановить", "sys:copier_stop", "danger"),
            ],
            [BACK_SCRIPTS],
        ],
    },
    "copier_short": {
        "title": "Копирование: недостаточно средств",
        "html": "💳 Недостаточно средств для запуска копирования.",
        "rows": [
            [b("💳 Пополнить баланс", "sys:topup", "success")],
            [CANCEL],
        ],
    },
}
