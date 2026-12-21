from shop_bot.services.seed_buttons import b, back

# The web version of the bot (webchat/): the one-time link is the slot's button, a new code
# comes under the text (handlers/user/web.py). The start-up seed adds it to every database.
VIDEO_KEY = "web_video"  # in place of a video the site cannot play (services/web_video.py)
PLAY_KEY = "web_play"  # opened by /start play or /start play_web_... from the site Mini App
MOVED_TEXT = (
    "✅ Аккаунт с сайта перенесён в Telegram: покупки, попытки и призы теперь здесь.\n\n"
    "🎬 Видео можно получить бесплатно — жми кнопку ниже."
)
FREE_VIDEO = "🎁 Получить видео бесплатно"
WEB_SCREENS: dict[str, dict] = {
    PLAY_KEY: {
        "title": "Веб-версия: открыть игру в Telegram",
        "text": (
            "🎡 Твоя игра готова!\n\n"
            "Нажми кнопку ниже, чтобы открыть колесо удачи прямо в Telegram."
        ),
        "rows": [
            [b("🎡 Играть", "sys:web_play", "success")],
            [b("🏠 В главное меню", "screen:main", "primary")],
        ],
    },
    VIDEO_KEY: {
        "title": "Веб-версия: видео ждёт в Telegram",
        "text": (
            "🎬 Видео готово!\n\nСмотреть его можно в Telegram: нажми кнопку ниже, видео уже "
            "ждёт тебя в боте.\n\nБот не открывается? Напиши менеджеру — он пришлёт видео лично."
        ),
        "rows": [
            [b("Открыть", "slot:web_video_open")],
            [b("✉️ Написать менеджеру", "url:https://t.me/lbwssupport")],
        ],
    },
    "web": {
        "title": "Веб-версия",
        "text": (
            "🌐 Веб-версия\n\nЭтот же бот в браузере — на телефоне и на компьютере. Покупки, "
            "архив и игры общие с Telegram.\n\nКод для входа пригодится, если Telegram не "
            "открывается: сохрани его."
        ),
        "rows": [
            [b("Открыть", "slot:web_open")],
            [b("🔑 Код для входа", "sys:web_code")],
            [back("⬅️ Назад", "screen:main")],
        ],
    },
    # After a guest of the site opened the bot here: a rich message whose button opens the game
    # with «ВИДЕО БЕСПЛАТНО» (handlers/user/web.py), the guest's old page only says where the
    # account went.
    "web_moved": {
        "title": "Веб-версия: аккаунт с сайта перенесён",
        "text": MOVED_TEXT,
        "rows": [[b(FREE_VIDEO, "sys:samples", "success")]],
    },
    # A guest's link opened in an account that took two guests already (web_guests.MAX_GUESTS):
    # the guest is not moved and stays on the site.
    "web_not_moved": {
        "title": "Веб-версия: аккаунт с сайта не перенесён",
        "text": (
            "Этот аккаунт с сайта нельзя перенести: в твой Telegram уже перенесены два аккаунта "
            "с сайта.\n\nПродолжай здесь, в Telegram: покупки, игры и архив работают так же."
        ),
        "rows": [[b("🏠 В главное меню", "screen:main")]],
    },
}
