"""The screens an invoice may be asked for from, for the owner's statistics (`invoices.place`). The page
of the games names its screen; only a word of this list is kept, anything else is left out."""

BOT, SITE = "bot", "site"  # a purchase in the chat of the bot, of the shop's site
GAME_PLACES = {
    "home": "главная",
    "wheel": "колесо",
    "sapper": "«Сапёр»",
    "reels": "«Барабаны»",
    "room": "секретное колесо",
    "sale": "сундуки со скидкой",
    "withdraw": "вывод звёзд",
    "profile": "профиль",
}


def game_place(word: object) -> str | None:
    """The screen as the page of the games names it; None for a word that is not in the list."""
    return word if isinstance(word, str) and word in GAME_PLACES else None
