"""What stands under a bought video by default: the seeded screen `video_note`."""

NOTE = "🎬 Ваше видео\n\nНе понравилось видео? Напиши менеджеру"
MANAGER = ("✉️ Написать менеджеру", "https://t.me/lbwssupport")


def buttons(markup) -> list[tuple[str, str | None]]:
    """(text, url) of every button of the keyboard under a video."""
    return [(b.text, b.url) for row in markup.inline_keyboard for b in row] if markup else []
