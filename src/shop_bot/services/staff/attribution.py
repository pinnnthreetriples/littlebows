"""First-touch staff attribution across Telegram bot, webchat /w/, Mini App, and guest merges."""

import hashlib
import secrets
from datetime import UTC, date, datetime, timedelta

from sqlalchemy import delete

from shop_bot.db.models.staff import StaffLink, StaffMember, UserAttribution
from shop_bot.repos.uow import Uow
from shop_bot.services.lifetime import utc_now
from shop_bot.services.staff.accounting import reconcile_game_payouts, review_flag_for
from shop_bot.services.staff.codes import clean_code

BOT_AGENTS = ("bot", "crawler", "spider", "telegrambot", "whatsapp", "discordbot", "preview")
MAX_WEB_CLICKS_DAY = 100_000


class _VisitDedup:
    """In-memory per-day dedup of web ?ref= visits BEFORE touching SQLite."""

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


def claim_web_visit(
    raw_code: str, address: str, agent: str, now: datetime | None = None
) -> tuple[str, str] | None:
    """Pre-DB dedup + bot filter: returns (clean_code, visitor_hash) if visit should hit DB."""
    if _is_crawler(agent):
        return None
    code = clean_code(raw_code)
    if not code:
        return None
    day = (now or utc_now()).replace(tzinfo=UTC).date()
    visitor = _WEB_VISITS.take(day, code, address, agent)
    return (code, visitor) if visitor is not None else None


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
    attributed = is_new_user and await uow.staff.attribute_if_absent(
        user_id, staff.id, link.id, channel, moment, _expiry(staff, moment)
    )
    await uow.staff.record_click(link.id, channel, "new" if attributed else "returning", moment)
    return link


async def attribute_launch(
    uow: Uow,
    user_id: int,
    raw_code: str,
    *,
    is_new_user: bool,
    dedup_key: str,
    now: datetime | None = None,
) -> StaffLink | None:
    """Mini App launch attribution with atomic DB-level click deduplication on `dedup_key`."""
    found = await _resolve_active(uow, raw_code)
    if found is None:
        return None
    link, staff = found
    moment = now or utc_now()
    attributed = is_new_user and await uow.staff.attribute_if_absent(
        user_id, staff.id, link.id, "webapp", moment, _expiry(staff, moment)
    )
    await uow.staff.record_dedup_click(
        link.id, "webapp", "new" if attributed else "returning", moment, dedup_key
    )
    return link


async def record_web_visit(
    uow: Uow,
    raw_code: str,
    address: str,
    agent: str,
    now: datetime | None = None,
    *,
    claimed: tuple[str, str] | None = None,
) -> bool:
    """Logs one deduplicated human visit on /w/?ref=<code>; ignores preview bots and reloads."""
    token = claimed if claimed is not None else claim_web_visit(raw_code, address, agent, now)
    if token is None:
        return False
    code, visitor = token
    found = await _resolve_active(uow, code)
    if found is None:
        return False
    link, _ = found
    await uow.staff.record_click(link.id, "web", "visit", now or utc_now(), visitor_hash=visitor)
    return True


async def merge_guest_attribution(
    uow: Uow, guest_id: int, user_id: int, *, user_is_new: bool
) -> None:
    """Transfers a web guest's attribution ONLY to a freshly created Telegram account.

    - Fresh TG account: copies attribution, re-runs self-ref/banned/linked check against TG ID on
      any unrefunded pre-merge guest sales, and reconciles game payout deductions.
    - Existing TG account: never hijacks organic attribution, flags only unrefunded pre-merge
      guest sales as `guest_existing`, and drops guest attribution.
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
        staff = await uow.staff.get(guest_attr.staff_id)
        if staff is not None:
            flag = await review_flag_for(uow, staff, user_id)
            if flag:
                await uow.staff_ledger.flag_unrefunded_sales(guest_id, flag)
        await reconcile_game_payouts(uow, guest_attr.staff_id, user_id, f"merge:{guest_id}")
    else:
        await uow.staff_ledger.flag_unrefunded_sales(guest_id, "guest_existing")
    await uow.session.execute(delete(UserAttribution).where(UserAttribution.user_id == guest_id))
