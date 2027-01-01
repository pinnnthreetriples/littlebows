"""Order-independent, rate-frozen, hold-aware game payout deduction reconciliation."""

from dataclasses import dataclass
from datetime import datetime

from shop_bot.db.models.room import Payout
from shop_bot.db.models.staff import StaffLedger
from shop_bot.repos.staff_ledger import LedgerSpec
from shop_bot.repos.uow import Uow
from shop_bot.services.lifetime import utc_now

DepositRow = tuple[datetime, int, int, datetime | None]
SliceRow = tuple[datetime | None, int, int]


def compute_payout_target(
    deposits: list[DepositRow],
    payouts: list[Payout],
    frozen_rates: dict[int, int],
    default_stars_out: int,
    moment: datetime,
) -> tuple[int, int]:
    """Cumulative target `(net_usd_micros, comm_usd_micros)` (both <= 0) across sent payouts.

    Each payout uses its own frozen `stars_out` rate (from when it was first recorded) and only
    draws against cleared game deposits made at or before that payout's timestamp.
    """
    ded_net, ded_comm = 0, 0
    for payout in payouts:
        if payout.amount <= 0:
            continue
        p_time = payout.sent_at or payout.created_at or moment
        elig_net = sum(net for at, net, _, _ in deposits if at <= p_time)
        elig_comm = sum(comm for at, _, comm, _ in deposits if at <= p_time)
        rem_net, rem_comm = max(elig_net - ded_net, 0), max(elig_comm - ded_comm, 0)
        if rem_net <= 0 or rem_comm <= 0:
            continue
        rate = frozen_rates.get(payout.id, default_stars_out)
        take_net = min(payout.amount * rate, rem_net)
        take_comm = min((take_net * rem_comm + rem_net // 2) // rem_net, rem_comm)
        ded_net += take_net
        ded_comm += take_comm
    return -ded_net, -ded_comm


def _allocate_release(
    delta_net: int,
    delta_comm: int,
    held_buckets: list[tuple[datetime, int, int]],
) -> list[SliceRow]:
    """Matches positive adjustments to existing held deduction buckets before `available`."""
    rem_net, rem_comm = delta_net, delta_comm
    slices: list[SliceRow] = []
    for hold_until, b_net, b_comm in held_buckets:
        take_net = min(rem_net, -b_net) if rem_net > 0 and b_net < 0 else 0
        take_comm = min(rem_comm, -b_comm) if rem_comm > 0 and b_comm < 0 else 0
        if take_net > 0 or take_comm > 0:
            slices.append((hold_until, take_net, take_comm))
            rem_net -= take_net
            rem_comm -= take_comm
    if rem_net != 0 or rem_comm != 0:
        slices.append((None, rem_net, rem_comm))
    return slices


def _allocate_deduct(
    delta_net: int,
    delta_comm: int,
    deposits: list[DepositRow],
    avail_ded: tuple[int, int],
    moment: datetime,
) -> list[SliceRow]:
    """Places new deductions against available deposits first, then earliest expiring hold."""
    held_dates = [h for _, _, _, h in deposits if h is not None and h > moment]
    if not held_dates:
        return [(None, delta_net, delta_comm)]
    held_until = min(held_dates)
    avail_dep_comm = sum(c for _, _, c, h in deposits if h is None or h <= moment)
    avail_room_comm = max(avail_dep_comm + avail_ded[1], 0)
    need_net, need_comm = -delta_net, -delta_comm
    if need_comm <= 0:
        avail_dep_net = sum(n for _, n, _, h in deposits if h is None or h <= moment)
        avail_room_net = max(avail_dep_net + avail_ded[0], 0)
        return [(None if avail_room_net >= need_net else held_until, delta_net, 0)]
    take_avail_comm = min(need_comm, avail_room_comm)
    if take_avail_comm <= 0:
        return [(held_until, delta_net, delta_comm)]
    if take_avail_comm >= need_comm:
        return [(None, delta_net, delta_comm)]
    take_avail_net = (need_net * take_avail_comm + need_comm // 2) // need_comm
    return [
        (None, -take_avail_net, -take_avail_comm),
        (held_until, -(need_net - take_avail_net), -(need_comm - take_avail_comm)),
    ]


@dataclass(frozen=True)
class _ReconcileCtx:
    staff_id: int
    link_id: int | None
    canonical: int
    trigger_key: str
    payout_id: int | None
    stars_out: int
    moment: datetime


async def _append_anchor(uow: Uow, ctx: _ReconcileCtx) -> StaffLedger | None:
    """Freezes `stars_out` when a payout is sent while a game deposit is still under review."""
    return await uow.staff_ledger.append(
        LedgerSpec(
            staff_id=ctx.staff_id,
            link_id=ctx.link_id,
            buyer_id=ctx.canonical,
            event_type="payout_deduct",
            idempotency_key=f"payrec:{ctx.staff_id}:{ctx.canonical}:anchor:{ctx.payout_id}",
            payout_id=ctx.payout_id,
            goods_kind="game_stars",
            method="payout",
            stars_rate_micros=ctx.stars_out,
            net_usd_micros=0,
            commission_usd_micros=0,
            created_at=ctx.moment,
        )
    )


async def _append_slices(
    uow: Uow, ctx: _ReconcileCtx, slices: list[SliceRow]
) -> StaffLedger | None:
    last: StaffLedger | None = None
    for idx, (hold_until, s_net, s_comm) in enumerate(slices):
        suffix = f"{ctx.trigger_key}:{idx}" if len(slices) > 1 else ctx.trigger_key
        last = await uow.staff_ledger.append(
            LedgerSpec(
                staff_id=ctx.staff_id,
                link_id=ctx.link_id,
                buyer_id=ctx.canonical,
                event_type="payout_deduct",
                idempotency_key=f"payrec:{ctx.staff_id}:{ctx.canonical}:{suffix}",
                payout_id=ctx.payout_id if idx == 0 else None,
                goods_kind="game_stars",
                method="payout",
                stars_rate_micros=ctx.stars_out,
                net_usd_micros=s_net,
                commission_usd_micros=s_comm,
                hold_until=hold_until,
                created_at=ctx.moment,
            )
        )
    return last


async def reconcile_game_payouts(
    uow: Uow,
    staff_id: int,
    buyer_id: int,
    trigger_key: str,
    *,
    payout_id: int | None = None,
    now: datetime | None = None,
) -> StaffLedger | None:
    """Reconciles cumulative game payout deductions for a buyer family against cleared deposits."""
    staff = await uow.staff.get(staff_id)
    if staff is None or not staff.deduct_payouts:
        return None
    canonical, family = await uow.staff.buyer_family_ids(buyer_id)
    attr = await uow.staff.attribution(canonical)
    if attr is None or attr.staff_id != staff_id:
        return None
    moment = now or utc_now()
    stars_out = await uow.settings.get_int("staff_stars_out_micros")
    ctx = _ReconcileCtx(
        staff_id, attr.link_id, canonical, trigger_key, payout_id, stars_out, moment
    )
    deposits = await uow.staff_ledger.cleared_game_deposits(staff_id, family)
    sent = await uow.staff_reports.sent_payouts_for_buyers(family)
    frozen = await uow.staff_reports.payout_rates_for_buyers(staff_id, family)
    target_net, target_comm = compute_payout_target(deposits, sent, frozen, stars_out, moment)
    held_buckets, avail_ded = await uow.staff_ledger.payout_deduct_buckets(staff_id, family, moment)
    cur_net = avail_ded[0] + sum(n for _, n, _ in held_buckets)
    cur_comm = avail_ded[1] + sum(c for _, _, c in held_buckets)
    delta_net, delta_comm = target_net - cur_net, target_comm - cur_comm
    if delta_net == 0 and delta_comm == 0:
        if payout_id is not None and payout_id not in frozen:
            if await uow.staff_reports.has_flagged_game_deposit(staff_id, family):
                return await _append_anchor(uow, ctx)
        return None
    if delta_comm > 0 or (delta_comm == 0 and delta_net > 0):
        slices = _allocate_release(delta_net, delta_comm, held_buckets)
    else:
        slices = _allocate_deduct(delta_net, delta_comm, deposits, avail_ded, moment)
    return await _append_slices(uow, ctx, slices)


async def record_game_payout(
    uow: Uow, payout: Payout, now: datetime | None = None
) -> StaffLedger | None:
    """Reconciles game payout deductions when a payout is marked sent (including «Уже отправил»)."""
    if payout.amount <= 0 or payout.status != "sent":
        return None
    canonical, _ = await uow.staff.buyer_family_ids(payout.user_id)
    attr = await uow.staff.attribution(canonical)
    if attr is None:
        return None
    return await reconcile_game_payouts(
        uow, attr.staff_id, canonical, f"p:{payout.id}", payout_id=payout.id, now=now
    )
