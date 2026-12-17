"""The newbie's timed messages sent before their ids were kept (rows from before x3pingmessage,
`message_id` NULL): ping_cleanup.py cannot delete them by id, so on the person's next message or
press (middlewares/pings.py) the ones on the site are looked for in the web chat, once.

A message there is the reminder when the bot sent it within `WINDOW` after the row was written,
its buttons do what the reminder's buttons do now (their callbacks and links: the labels are the
owner's and translated) and its text ends with the reminder's text as composed now (the name
before it may have changed since). It is deleted as any message of the page: an open page drops
it at once, one opened later never gets it. A message less surely the reminder stays. Either way
the row is settled (`GONE`) and never looked at again: one sent to Telegram cannot be found and
is only settled."""

import logging
from datetime import UTC
from typing import Any, Protocol

from shop_bot.config import Settings
from shop_bot.db.models.newbie_pings import GONE, NewbiePing
from shop_bot.repos.uow import Uow
from shop_bot.services.i18n import BASE, using
from shop_bot.services.newbie_pings import KIND, ping_screen
from shop_bot.services.ping_cleanup import on_site
from shop_bot.services.render import Rendered

logger = logging.getLogger(__name__)
WINDOW = 120  # seconds from the row to its message: a tick sends its 20 one after another
Body = dict[str, Any]


class Site(Protocol):
    """The web chat (webchat/chat.py): its messages as a page gets them, and their deletion."""

    async def history(self, user_id: int) -> list[Body]: ...

    async def delete(self, user_id: int, message_id: int) -> bool: ...


_site: Site | None = None


def set_site(site: Site | None) -> None:
    """Called when the web chat starts (None when it stops)."""
    global _site
    _site = site


async def settle(
    uow: Uow, config: Settings, user_id: int, rows: list[NewbiePing], keep: int | None = None
) -> None:
    """Deletes from the user's web chat the messages of `rows` found there; settles every row.
    `keep`: the message the person pressed (on the page: an id of the web chat's) stays, as in
    ping_cleanup.py."""
    site = _site
    if site is not None:
        shown = await site.history(user_id)
        pressed = keep if on_site(user_id) else None
        for row in rows:
            found = await _find(uow, config, row, shown)
            if found is not None and found != pressed and await site.delete(user_id, found):
                logger.info("Old newbie message %s of %s deleted from the site", row.kind, user_id)
    for row in rows:
        row.message_id = GONE


async def _find(uow: Uow, config: Settings, row: NewbiePing, shown: list[Body]) -> int | None:
    """The id of the row's message among `shown`; None when none is surely it."""
    kind = KIND.get(row.kind)
    start = int(row.sent_at.replace(tzinfo=UTC).timestamp())
    near = [m for m in shown if _from_bot(m["body"]) and 0 <= _at(m["body"]) - start <= WINDOW]
    if kind is None or not near:
        return None
    user = await uow.users.get(row.user_id)
    with using(user.lang if user is not None and user.lang else BASE):
        # these were sent before the new game: their «Играть» has the old address
        screen = await ping_screen(uow, kind, row.user_id, config.webapp_url, named=False)
    return next((m["id"] for m in near if _same(m["body"], screen)), None)


def _from_bot(body: Body) -> bool:
    return bool(body.get("out")) and not body.get("service")


def _at(body: Body) -> int:
    at = body.get("at")
    return at if isinstance(at, int) else -1


def _same(body: Body, screen: Rendered) -> bool:
    text = body.get("text")
    own = screen.text.strip()
    shown_targets = [[_target(b) for b in row] for row in body.get("rows") or []]
    return (
        bool(own)
        and isinstance(text, str)
        and text.endswith(own)
        and shown_targets == _targets(screen)
    )


def _target(button: Body) -> str | None:
    """What a button of the page does: its callback, link or Mini App."""
    return button.get("data") or button.get("url") or button.get("app")


def _targets(screen: Rendered) -> list[list[str | None]]:
    found = [[s.callback or s.url or s.web_app for s in row] for row in screen.rows]
    return [[target for target in row if target] for row in found if any(row)]
