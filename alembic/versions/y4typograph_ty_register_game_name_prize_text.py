"""Default texts by the ty-register and one name of the game: «Колесо удачи».

REWRITES DEFAULT TEXTS ONLY WHERE NOBODY HAS TOUCHED THEM; deletes nothing. The shop speaks to the
player as «ты» (the screens said «вы» and «выберите»), the game is «Колесо удачи» everywhere (the
games screen said «Колесо фортуны, кости и сапёр» and promised dice and minesweeper that are not
there yet), the won video comes with «🎁 Видео твоё — приз колеса удачи. Смотри:», and the buttons
«📂МОЙ АРХИВ📂» and «🌐 EN / RU» are «📂 Мой архив» and «🌐 Язык».

A screen's Russian text is changed only while it is still exactly the old default with no
formatting. The translations of a screen whose meaning changed (the games screen, the prize, the
wheel's result, the archive) that the owner has not written by hand are removed, so the start-up
seed puts in the new shipped ones; the translations of a text that only changed to «ты» stay. A
button is renamed only while it still has the old label and the action it was seeded with, and its
shipped old translations go the same way. The wheel's name in `games` and the title of the screen
`wheel_spin` change only while they are still «Колесо фортуны». Running it again changes nothing.
The downgrade puts the old texts and names back where the new ones are still untouched.
"""

import json

from alembic import op
import sqlalchemy as sa

revision = "y4typograph"
down_revision = "y3spinsindex"
branch_labels = None
depends_on = None

# Screen key -> (old Russian text, new one, whether its translations must be made again).
TEXTS = {
    "language": (
        "🌐 Choose your language\nВыберите язык",
        "🌐 Choose your language\nВыбери язык",
        False,
    ),
    "main": (
        "Выберите раздел в меню внизу.",
        "Выбери раздел в меню внизу.",
        False,
    ),
    "games": (
        "🎰 Испытай удачу\n\nКолесо фортуны, кости и сапёр. В каждой игре — бесплатная попытка, а призы — видео из архива.",
        "🎡 Колесо удачи\n\nКаждый день — одна бесплатная попытка, призы — видео из архива. Скоро — кости и сапёр.",
        True,
    ),
    "wheel_spin": (
        "🎡 Колесо фортуны",
        "🎡 Колесо удачи",
        True,
    ),
    "videos": (
        "Выберите, какое видео вы хотите.",
        "Какое видео хочешь?",
        False,
    ),
    "videos_regular": (
        "🎬 Купить видео\n\nВ нашем архиве 5000+ уникальных видео.\n\nКупили за месяц: {bought}\nВ наличии: {stock}\nВыдача: сразу после успешной оплаты\n\nВыберите количество:",
        "🎬 Купить видео\n\nВ нашем архиве 5000+ уникальных видео.\n\nКупили за месяц: {bought}\nВ наличии: {stock}\nВыдача: сразу после успешной оплаты\n\nВыбери количество:",
        False,
    ),
    "premium_empty": (
        "Премиум-видео раскуплены. Ожидайте пополнения эксклюзива.",
        "Премиум-видео раскуплены. Жди пополнения эксклюзива.",
        False,
    ),
    "video_count": (
        "✍️ Отправьте количество видео сообщением.",
        "✍️ Отправь количество видео сообщением.",
        False,
    ),
    "pay": (
        "Выберите способ оплаты. После оплаты выдача начнётся автоматически.",
        "Выбери способ оплаты. После оплаты выдача начнётся автоматически.",
        False,
    ),
    "promo_ask": (
        "🏷 Отправьте промокод сообщением.",
        "🏷 Отправь промокод сообщением.",
        False,
    ),
    "pay_invoice": (
        "Нажмите «Перейти к оплате» — после оплаты заказ придёт сюда автоматически.",
        "Нажми «Перейти к оплате» — после оплаты заказ придёт сюда автоматически.",
        False,
    ),
    "game_prize": (
        "🎁 Твой приз!",
        "🎁 Видео твоё — приз колеса удачи. Смотри:",
        True,
    ),
    "videos_soon": (
        "🎬 Купить видео\n\nСкоро будет! Видео пока готовятся — загляните позже.",
        "🎬 Купить видео\n\nСкоро будет! Видео пока готовятся — загляни позже.",
        False,
    ),
    "video_note": (
        "🎬 Ваше видео\n\nНе понравилось видео? Напиши менеджеру",
        "🎬 Твоё видео\n\nНе понравилось видео? Напиши менеджеру",
        False,
    ),
    "premium_oversold": (
        "Копии закончились. Обратитесь в поддержку.",
        "Копии закончились. Обратись в поддержку.",
        False,
    ),
    "premium_list": (
        "💎 Премиум-видео\n\nВыберите выпуск:",
        "💎 Премиум-видео\n\nВыбери выпуск:",
        False,
    ),
    "premium_owned": (
        "✅ Это видео уже у вас: оно лежит в разделе «Мой архив».",
        "✅ Это видео уже у тебя: оно лежит в разделе «Мой архив».",
        False,
    ),
    "premium_undelivered": (
        "Оплата получена, но отправить видео не получилось. Напишите в поддержку: мы выдадим видео или вернём деньги.",
        "Оплата получена, но отправить видео не получилось. Напиши в поддержку: мы выдадим видео или вернём деньги.",
        False,
    ),
    "premium_duplicate": (
        "Это видео у вас уже есть: оно лежит в разделе «Мой архив». Повторная оплата будет возвращена, напишите в поддержку.",
        "Это видео у тебя уже есть: оно лежит в разделе «Мой архив». Повторная оплата будет возвращена, напиши в поддержку.",
        False,
    ),
    "web_video": (
        "🎬 Видео готово!\n\nСмотреть его можно в Telegram: нажмите кнопку ниже, видео уже ждёт вас в боте.\n\nБот не открывается? Напишите менеджеру — он пришлёт видео лично.",
        "🎬 Видео готово!\n\nСмотреть его можно в Telegram: нажми кнопку ниже, видео уже ждёт тебя в боте.\n\nБот не открывается? Напиши менеджеру — он пришлёт видео лично.",
        False,
    ),
    "web": (
        "🌐 Веб-версия\n\nЭтот же бот в браузере — на телефоне и на компьютере. Покупки, архив и игры общие с Telegram.\n\nКод для входа пригодится, если Telegram не открывается: сохраните его.",
        "🌐 Веб-версия\n\nЭтот же бот в браузере — на телефоне и на компьютере. Покупки, архив и игры общие с Telegram.\n\nКод для входа пригодится, если Telegram не открывается: сохрани его.",
        False,
    ),
    "web_moved": (
        "✅ Аккаунт с сайта перенесён в Telegram: покупки, попытки и призы теперь здесь.\n\nЧтобы продолжить в браузере, откройте веб-версию кнопкой ниже — ссылка одноразовая.",
        "✅ Аккаунт с сайта перенесён в Telegram: покупки, попытки и призы теперь здесь.\n\nЧтобы продолжить в браузере, открой веб-версию кнопкой ниже — ссылка одноразовая.",
        False,
    ),
    "web_not_moved": (
        "Этот аккаунт с сайта нельзя перенести: в ваш Telegram уже перенесены два аккаунта с сайта.\n\nПродолжайте здесь, в Telegram: покупки, игры и архив работают так же.",
        "Этот аккаунт с сайта нельзя перенести: в твой Telegram уже перенесены два аккаунта с сайта.\n\nПродолжай здесь, в Telegram: покупки, игры и архив работают так же.",
        False,
    ),
    "full_access": (
        "💎 Полный доступ\n\nВыберите тариф:",
        "💎 Полный доступ\n\nВыбери тариф:",
        False,
    ),
    "full_access_owned": (
        "✅ Уже куплено. Ваша ссылка на архив:",
        "✅ Уже куплено. Твоя ссылка на архив:",
        False,
    ),
    "full_access_bought": (
        "✅ Спасибо за покупку! Ваша ссылка на архив:",
        "✅ Спасибо за покупку! Твоя ссылка на архив:",
        False,
    ),
    "archive": (
        "📂МОЙ АРХИВ📂",
        "📂 Мой архив",
        True,
    ),
    "support": (
        "💬 Поддержка\n\nЕсть вопрос или проблема? Напишите нашему менеджеру.",
        "💬 Поддержка\n\nЕсть вопрос или проблема? Напиши нашему менеджеру.",
        False,
    ),
}
# (action, old label, new label, the old shipped translations, frozen from locales/*.json «buttons»).
BUTTONS = (
    (
        "sys:archive",
        "📂МОЙ АРХИВ📂",
        "📂 Мой архив",
        {
            "ar": "📂أرشيفي📂",
            "de": "📂MEIN ARCHIV📂",
            "en": "📂MY ARCHIVE📂",
            "es": "📂MI ARCHIVO📂",
            "fr": "📂MES ARCHIVES📂",
            "it": "📂IL MIO ARCHIVIO📂",
            "nl": "📂MIJN ARCHIEF📂",
            "pl": "📂MOJE ARCHIWUM📂",
            "pt": "📂MEU ARQUIVO📂",
            "tr": "📂ARŞİVİM📂",
            "uk": "📂МІЙ АРХІВ📂",
        },
    ),
    (
        "sys:language",
        "🌐 EN / RU",
        "🌐 Язык",
        {
            "ar": "🌐 EN / RU",
            "de": "🌐 EN / RU",
            "en": "🌐 EN / RU",
            "es": "🌐 EN / RU",
            "fr": "🌐 EN / RU",
            "it": "🌐 EN / RU",
            "nl": "🌐 EN / RU",
            "pl": "🌐 EN / RU",
            "pt": "🌐 EN / RU",
            "tr": "🌐 EN / RU",
            "uk": "🌐 EN / RU",
        },
    ),
    (
        "sys:wheel",
        "🎡 Колесо фортуны",
        "🎡 Колесо удачи",
        {
            "ar": "🎡 عجلة الحظ",
            "de": "🎡 Glücksrad",
            "en": "🎡 Wheel of Fortune",
            "es": "🎡 Rueda de la fortuna",
            "fr": "🎡 Roue de la fortune",
            "it": "🎡 Ruota della fortuna",
            "nl": "🎡 Rad van fortuin",
            "pl": "🎡 Koło fortuny",
            "pt": "🎡 Roda da fortuna",
            "tr": "🎡 Çarkıfelek",
            "uk": "🎡 Колесо фортуни",
        },
    ),
)
WHEEL = ("Колесо фортуны", "Колесо удачи")


def _keep(value: object) -> bool:
    """A translation the owner wrote by hand (or that is not a shipped dict at all) stays."""
    return not isinstance(value, dict) or bool(value.get("manual"))


def _rewrite(bind, key: str, old: str, new: str, reset: bool) -> None:
    row = bind.execute(
        sa.text('SELECT id, text, entities, texts FROM screens WHERE "key" = :k'), {"k": key}
    ).first()
    if row is None or row.text != old or json.loads(row.entities or "[]"):
        return
    texts = json.loads(row.texts or "{}")
    if reset and isinstance(texts, dict):
        texts = {lang: value for lang, value in texts.items() if _keep(value)}
    bind.execute(
        sa.text("UPDATE screens SET text = :text, texts = :texts WHERE id = :id"),
        {"text": new, "texts": json.dumps(texts), "id": row.id},
    )


def _relabel(bind, action: str, old: str, new: str, shipped: dict[str, str]) -> None:
    for row in bind.execute(
        sa.text("SELECT id, texts FROM buttons WHERE text = :old AND action = :a"),
        {"old": old, "a": action},
    ).all():
        texts = json.loads(row.texts or "{}")
        if isinstance(texts, dict):
            texts = {lang: v for lang, v in texts.items() if v != shipped.get(lang)}
        bind.execute(
            sa.text("UPDATE buttons SET text = :text, texts = :texts WHERE id = :id"),
            {"text": new, "texts": json.dumps(texts), "id": row.id},
        )


def _wheel(bind, old: str, new: str) -> None:
    bind.execute(
        sa.text("UPDATE games SET title = :new WHERE kind = 'wheel' AND title = :old"),
        {"new": new, "old": old},
    )
    bind.execute(
        sa.text("UPDATE screens SET title = :new WHERE \"key\" = 'wheel_spin' AND title = :old"),
        {"new": new, "old": old},
    )


def upgrade() -> None:
    bind = op.get_bind()
    for key, (old, new, reset) in TEXTS.items():
        _rewrite(bind, key, old, new, reset)
    for action, old, new, shipped in BUTTONS:
        _relabel(bind, action, old, new, shipped)
    _wheel(bind, *WHEEL)


def downgrade() -> None:
    bind = op.get_bind()
    for key, (old, new, reset) in TEXTS.items():
        _rewrite(bind, key, new, old, reset)
    for action, old, new, _ in BUTTONS:
        _relabel(bind, action, new, old, {})
    _wheel(bind, WHEEL[1], WHEEL[0])
