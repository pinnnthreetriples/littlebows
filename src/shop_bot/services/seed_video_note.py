from shop_bot.services.seed_buttons import b

# What stands under every bought video, in the chat and from «Мой архив» (services/video_note.py):
# the screen's text is the caption, its buttons hang on the video. The seed adds the screen to
# databases that already exist.
KEY = "video_note"
NOTE_SCREENS: dict[str, dict] = {
    KEY: {
        "title": "Видео: подпись под купленным видео",
        "text": "🎬 Ваше видео\n\nНе понравилось видео? Напиши менеджеру",
        "rows": [[b("✉️ Написать менеджеру", "url:https://t.me/lbwssupport")]],
    },
}
