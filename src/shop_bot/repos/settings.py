import logging
from collections.abc import Callable, Iterable

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.content import Setting
from shop_bot.repos.log import note
from shop_bot.repos.settings_list import KNOWN, Kind, Known, known

logger = logging.getLogger(__name__)
DEFAULTS: dict[str, str] = {line.name: line.default for line in KNOWN if line.default is not None}
_told: set[str] = set()  # the names `mistake` has logged


def mistake(key: str, what: str) -> None:
    """A wrong name, kind or value of a setting is an error in the code. A purchase must not break
    on it, so the log gets one line for a name, never with the value, and all goes on as if it were
    right. The tests put a function that raises in its place (tests/conftest.py)."""
    if key not in _told:
        _told.add(key)
        logger.error("Setting %s: %s", key, what)


def _line(key: str, kind: Kind | None = None) -> Known | None:
    """The setting's line of the list; `kind` is what it is about to be read as."""
    line = known(key)
    if line is None:
        mistake(key, "there is no such name in repos/settings_list.py")
    elif kind is not None and line.kind is not kind:
        mistake(key, f"it is read as a {kind}, but it is a {line.kind}")
    return line


# The settings whose changes the shop's log tells (repos/log.py): the owner's numbers and switches.
# None of them holds a secret: those have no default (settings_list.py). The correction writes its own log.
LOGGED = DEFAULTS.keys() - {"stoploss_factor", "stoploss_at"}


def int_of(key: str, value: str) -> int:
    """A setting's text as a whole number; a broken one reads as the key's default."""
    _line(key, Kind.NUMBER)
    return int(value) if value.lstrip("-").isdigit() else int(DEFAULTS.get(key, "0") or 0)


class SettingsRepo:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session
        # Told of every value that changes: (key, before, after). Set for an admin's press only.
        self.on_change: Callable[[str, str, str], None] | None = None

    async def get(self, key: str, *, fresh: bool = False) -> str:
        _line(key)
        row = await self.session.get(Setting, key, populate_existing=fresh)
        return row.value if row else DEFAULTS.get(key, "")

    async def get_int(self, key: str, *, fresh: bool = False) -> int:
        return int_of(key, await self.get(key, fresh=fresh))

    async def get_bool(self, key: str, *, fresh: bool = False) -> bool:
        _line(key, Kind.SWITCH)
        return (await self.get(key, fresh=fresh)) == "1"

    async def set(self, key: str, value: str) -> None:
        line = _line(key)
        if line is not None and not line.fits(value):
            mistake(key, "a value was saved that does not fit its kind or its bounds")
        row = await self.session.get(Setting, key)
        before = row.value if row else DEFAULTS.get(key, "")
        if self.on_change is not None and before != value:
            self.on_change(key, before, value)
        if key in LOGGED and before != value:
            note(self.session, "setting", data={"key": key, "old": before, "new": value})
        if row is None:
            self.session.add(Setting(key=key, value=value))
        else:
            row.value = value

    async def many(self, keys: Iterable[str]) -> dict[str, str]:
        """These settings in one query; a key with no row has its default."""
        wanted = set(keys)
        for key in wanted:
            _line(key)
        rows = (await self.session.scalars(select(Setting).where(Setting.key.in_(wanted)))).all()
        return {key: DEFAULTS.get(key, "") for key in wanted} | {r.key: r.value for r in rows}

    async def all(self) -> dict[str, str]:
        rows = (await self.session.scalars(select(Setting))).all()
        return DEFAULTS | {row.key: row.value for row in rows}
