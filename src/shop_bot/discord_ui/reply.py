"""What a view answers with. No Discord types here, so views are testable with a plain Uow."""

from collections.abc import Awaitable, Callable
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


@dataclass(frozen=True)
class Attachment:
    name: str
    data: bytes
    caption: str = ""


@dataclass(frozen=True)
class Download:
    """A file the view sends after its answer was acknowledged: building it may take longer
    than the three seconds Discord gives, so `make` runs once the click is deferred. It returns
    the file, or the text to tell instead when there is nothing to send."""

    make: Callable[[], Awaitable[Attachment | str]]


@dataclass(frozen=True)
class Spin:
    """An animation: the message shows each of `frames` (an embed's text) `pause` seconds apart,
    then `final`. `order_id` is the prize whose videos go to the player's DMs once the last
    frame is shown (None: nothing to send)."""

    frames: tuple[str, ...]
    final: Rendered
    pause: float
    user_id: int
    order_id: int | None = None


Reply = Rendered | Notice | ModalSpec | Download | Spin
