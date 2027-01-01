from typing import Annotated

from aiogram.filters.callback_data import CallbackData
from pydantic import Field

# Callback data comes back from the client and can be forged. A value outside these bounds
# fails to unpack, so the handler is never called and the button gets the "outdated" alert.
Id = Annotated[int, Field(ge=0, le=2**63 - 1)]  # fits an SQLite INTEGER


class NavCb(CallbackData, prefix="n"):
    key: str


class SysCb(CallbackData, prefix="s"):
    name: str
    arg: Id = 0


class NoopCb(CallbackData, prefix="noop"):
    pass


class AdmCb(CallbackData, prefix="a"):
    section: str
    action: str = "list"
    item_id: Id = 0
    page: Id = 1
    value: str = ""


class EditCb(CallbackData, prefix="e"):
    action: str
    screen_id: Id = 0
    button_id: Id = 0
    value: str = ""


class LangCb(CallbackData, prefix="lg"):
    """A flag on the language screen; an unknown code is refused by the handler."""

    code: Annotated[str, Field(max_length=8)]


class StaffCb(CallbackData, prefix="stf"):
    """Callbacks inside the employee self-view cabinet (/staff)."""

    action: str = "home"
    item_id: Id = 0
    page: Id = 1
    value: str = ""
