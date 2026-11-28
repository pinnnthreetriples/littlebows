"""What a view answers with. No Discord types here, so views are testable with a plain Uow."""

from dataclasses import dataclass

from shop_bot.services.i18n import mark
from shop_bot.services.render import Rendered

SOON = mark("Этот раздел скоро появится в Discord.")
GONE = mark("Этот раздел недоступен.")

MAX_INPUTS = 5  # Discord: a modal holds at most five text fields


@dataclass(frozen=True)
class Notice:
    """A short private answer instead of a screen."""

    text: str


@dataclass(frozen=True)
class ModalInput:
    """One text field of a modal. `key` names the value in the submit handler's dict."""

    key: str
    label: str
    placeholder: str | None = None
    min_length: int = 0
    max_length: int | None = None
    paragraph: bool = False  # a multi-line box instead of a one-line field
    required: bool = True
    default: str | None = None


@dataclass(frozen=True)
class ModalSpec:
    """A form to open instead of a screen: its submit goes to the `@dmodal(name)` handler with
    `arg`. Only a button click can answer with it (Discord opens a modal on a click)."""

    title: str
    name: str
    inputs: tuple[ModalInput, ...]
    arg: int = 0

    def __post_init__(self) -> None:
        if not 1 <= len(self.inputs) <= MAX_INPUTS:
            raise ValueError(f"a modal has 1..{MAX_INPUTS} inputs, got {len(self.inputs)}")

    @property
    def custom_id(self) -> str:
        return f"m:{self.name}:{self.arg}"


Reply = Rendered | Notice | ModalSpec
