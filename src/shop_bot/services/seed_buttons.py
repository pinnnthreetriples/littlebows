BACK_ICON = "5249324237650414347"  # the premium arrow every back/cancel button wears by default


def b(text: str, action: str, style: str | None = None, icon: str | None = None) -> dict:
    return {"text": text, "action": action, "style": style, "icon": icon}


def back(text: str, action: str) -> dict:
    """A back or cancel button: red, with the premium arrow, like those in production."""
    return b(text, action, "danger", BACK_ICON)
