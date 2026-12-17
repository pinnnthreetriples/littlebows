"""What the web chat cannot show, apart from the rest of files.py: the drawing process
(render.py) needs it without loading aiogram, which takes seconds to import."""


class Missing(Exception):
    """The file cannot be shown: unknown, gone or too big for the Bot API."""
