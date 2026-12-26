"""«📒 Журнал»: which admin did what and when. Everything an admin does with money, goods, access
and people passes through `note`, which adds the row to the transaction of the change itself: what
is rolled back leaves no row. So `note` is called once the change has succeeded and before its
commit: a refusal (Notice) commits what was written before it (handlers/ui.py refuse).

The settings write their rows themselves: `watch` marks the unit of work of an admin's press, and
the repository then tells of every value that changes. The services the bot and the Mini App share
take the admin from there too (`uow.actor`); a player's or the job's unit of work has none.

A secret never gets in: a hidden setting only says that it changed (admin_journal_words.py), and a
link or a token inside a text somebody typed is covered here."""

import re
from datetime import date, datetime, timedelta

from shop_bot.db.models.admin_actions import TARGET_MAX, VALUE_MAX, AdminAction
from shop_bot.redact import mask
from shop_bot.repos.uow import Uow
from shop_bot.services.admin_journal_words import SETTINGS
from shop_bot.services.entities import utf16_len
from shop_bot.services.lifetime import utc_now

KEEP = timedelta(days=180)
CHANGED = "изменено"
LINK = re.compile(r"\S+://\S+|\b(?:[\w-]+\.)+[a-z]{2,}/\S+", re.IGNORECASE)
_trimmed: date | None = None  # the day the old rows were last removed


def cut(text: str, limit: int) -> str:
    """At most `limit` characters as Telegram counts them, the cut one marked with «…»."""
    if utf16_len(text) <= limit:
        return text
    return text.encode("utf-16-le")[: 2 * (limit - 1)].decode("utf-16-le", "ignore") + "…"


def clean(text: str, limit: int) -> str:
    """One line with no link and no token in it."""
    return cut(mask(LINK.sub("(ссылка)", " ".join(text.split()))), limit)


def note(
    uow: Uow, admin_id: int | None, action: str, target: str, before: str = "", after: str = ""
) -> None:
    """One row about what the admin did; None: it was no admin, so there is nothing to tell."""
    if admin_id is None:
        return
    uow.add(
        AdminAction(
            at=utc_now(),
            admin_id=admin_id,
            action=action,
            target=clean(target, TARGET_MAX),
            before=clean(before, VALUE_MAX),
            after=clean(after, VALUE_MAX),
        )
    )


def changed(
    uow: Uow, admin_id: int | None, action: str, target: str, before: str, after: str
) -> None:
    """`note`, unless the value stayed as it was."""
    if before != after:
        note(uow, admin_id, action, target, before, after)


def watch(uow: Uow, admin_id: int) -> None:
    """From here on this unit of work is the admin's: see the module's text."""
    told: set[str] = set()  # the hidden ones: a login and its password are one account

    def setting(key: str, before: str, after: str) -> None:
        label, show = SETTINGS.get(key, ("", None))
        if not label or label in told:
            return
        if show is None:
            told.add(label)
            note(uow, admin_id, "setting", label, after=CHANGED)
        else:
            note(uow, admin_id, "setting", label, show(before), show(after))

    uow.actor = admin_id
    uow.settings.on_change = setting


async def person(uow: Uow, user_id: int) -> str:
    """«@anna (id 5)», «Анна (id 5)»: the id stays certain when the name changes."""
    user = await uow.users.get(user_id)
    name = (f"@{user.username}" if user.username else user.first_name) if user else ""
    return f"{name} (id {user_id})" if name else f"id {user_id}"


async def trim_journal(uow: Uow, now: datetime) -> None:
    """Once a day (and after a start) the rows older than KEEP go, those of contact_moves too."""
    global _trimmed
    if _trimmed == now.date():
        return
    await uow.admin_actions.forget_before(now - KEEP)
    await uow.users.contacts.forget_before(now - KEEP)
    await uow.commit()
    _trimmed = now.date()
