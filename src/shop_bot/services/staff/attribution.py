"""First-touch staff attribution across Telegram bot, webchat /w/, Mini App, and guest merges."""

import hashlib
import secrets
from datetime import UTC, date, datetime, timedelta

from sqlalchemy import delete

from shop_bot.db.models.staff import StaffLink, StaffMember, UserAttribution
from shop_bot.repos.uow import Uow
from shop_bot.services.lifetime import utc_now
from shop_bot.services.staff.codes import clean_code

BOT_AGENTS = ("bot", "crawler", "spider", "telegrambot", "whatsapp", "discordbot", "preview")
MAX_WEB_CLICKS_DAY = 100_000


class _VisitDedup:
    """In-memory per-day dedup of web ?ref= visits so refreshes/bots do not bloat link_clicks."""

    def __init__(self) -> None:
        self._day: date | None = None
        self._salt = b""
        self._seen: set[bytes] = set()

    def take(self, day: date, code: str, address: str, agent: str) -> str | None:
        if day != self._day:
            self._day, self._salt, self._seen = day, secrets.token_bytes(16), set()
        if len(self._seen) >= MAX_WEB_CLICKS_DAY:
            return None
        digest = hashlib.sha256(self._salt + f"{code}\n{address}\n{agent}".encode()).digest()[:12]
        if digest in self._seen:
            return None
        self._seen.add(digest)
        return digest.hex()


_WEB_VISITS = _VisitDedup()


def _is_crawler(agent: str) -> bool:
    low = agent.lower()
    return not low or any(word in low for word in BOT_AGENTS)


async def _resolve_active(uow: Uow, raw_code: str) -> tuple[StaffLink, StaffMember] | None:
    code = clean_code(raw_code)
    if not code:
        return None
    link = await uow.staff.link_by_code(code)
    if link is None or not link.active:
        return None
    staff = await uow.staff.get(link.staff_id)
    if staff is None or staff.status != "active":
        return None
    return link, staff


def _expiry(staff: StaffMember, now: datetime) -> datetime | None:
    return now + timedelta(days=staff.window_days) if staff.window_days else None


async def attribute_entry(
    uow: Uow,
    user_id: int,
    raw_code: str,
    *,
    is_new_user: bool,
    channel: str,
    now: datetime | None = None,
) -> StaffLink | None:
    """Records a click on a valid staff link and attributes `user_id` if brand new."""
    found = await _resolve_active(uow, raw_code)
    if found is None:
        return None
    link, staff = found
    moment = now or utc_now()
    attributed = False
    if is_new_user:
        attributed = await uow.staff.attribute_if_absent(
            user_id, staff.id, link.id, channel, moment, _expiry(staff, moment)
        )
    kind = "new" if attributed else "returning"
    await uow.staff.record_click(link.id, channel, kind, moment)
    return link


async def record_web_visit(
    uow: Uow, raw_code: str, address: str, agent: str, now: datetime | None = None
) -> bool:
    """Logs one deduplicated human visit on /w/?ref=<code>; ignores preview bots and reloads."""
    if _is_crawler(agent):
        return False
    found = await _resolve_active(uow, raw_code)
    if found is None:
        return False
    link, _ = found
    moment = now or utc_now()
    day = moment.replace(tzinfo=UTC).date()
    visitor = _WEB_VISITS.take(day, link.code, address, agent)
    if visitor is None:
        return False
    await uow.staff.record_click(link.id, "web", "visit", moment, visitor_hash=visitor)
    return True


async def merge_guest_attribution(
    uow: Uow, guest_id: int, user_id: int, *, user_is_new: bool
) -> None:
    """Transfers a web guest's attribution ONLY to a freshly created Telegram account.

    If the Telegram account already existed, the guest's attribution is dropped (preventing
    organic-whale hijacking) and any pre-merge guest sales are flagged for admin review.
    """
    guest_attr = await uow.staff.attribution(guest_id)
    if guest_attr is None:
        return
    if user_is_new:
        await uow.staff.attribute_if_absent(
            user_id,
            guest_attr.staff_id,
            guest_attr.link_id,
            guest_attr.channel,
            guest_attr.attributed_at,
            guest_attr.expires_at,
        )
    else:
        await uow.staff_ledger.flag_guest_sales(guest_id)
    await uow.session.execute(delete(UserAttribution).where(UserAttribution.user_id == guest_id))
