"""Order-independent, rate-frozen, bucket-exact game payout deduction reconciliation."""

from dataclasses import dataclass
from datetime import datetime

from shop_bot.db.models.room import Payout
from shop_bot.db.models.staff import StaffLedger, StaffMember
from shop_bot.repos.staff_ledger import GameDeposit, LedgerSpec
from shop_bot.repos.uow import Uow
from shop_bot.services.lifetime import utc_now

BucketMap = dict[datetime | None, tuple[int, int]]
SliceRow = tuple[datetime | None, int, int]


def _add_pair(mapping: BucketMap, key: datetime | None, net: int, comm: int) -> None:
    prev_n, prev_c = mapping.get(key, (0, 0))
    mapping[key] = (prev_n + net, prev_c + comm)


def _charge_staff(
    sid: int,
    take_net: int,
    pool_net: dict[int, int],
    pool_comm: dict[int, int],
    ded: dict[int, list[int]],
) -> None:
    rem_n, rem_c = pool_net[sid], pool_comm[sid]
    take_c = min((take_net * rem_c + rem_n // 2) // rem_n, rem_c) if rem_c > 0 else 0
    pool_net[sid] = rem_n - take_net
    pool_comm[sid] = rem_c - take_c
    slot = ded.setdefault(sid, [0, 0])
    slot[0] += take_net
    slot[1] += take_c


def _apply_payout(
    payout: Payout,
    p_rates: dict[int, int],
    pool_net: dict[int, int],
    pool_comm: dict[int, int],
    ded: dict[int, list[int]],
) -> None:
    active = [s for s in sorted(p_rates) if pool_net.get(s, 0) > 0]
    if not active or payout.amount <= 0:
        return
    if len(active) == 1:
        sid = active[0]
        take = min(payout.amount * p_rates[sid], pool_net[sid])
        _charge_staff(sid, take, pool_net, pool_comm, ded)
        return
    total_avail = sum(pool_net[s] for s in active)
    rem_take = min(payout.amount * p_rates[active[0]], total_avail)
    total_pool = total_avail
    for idx, sid in enumerate(active):
        if rem_take <= 0:
            break
        orig = pool_net[sid]
        share = (
            min(rem_take, orig)
            if idx == len(active) - 1
            else min((rem_take * orig + total_pool // 2) // total_pool, orig)
        )
        if share > 0:
            _charge_staff(sid, share, pool_net, pool_comm, ded)
            rem_take -= share
        total_pool -= orig


def _target_buckets(need_net: int, need_comm: int, caps: BucketMap, moment: datetime) -> BucketMap:
    """Distributes deductions in maturity order (`None` available first, then earliest hold)."""
    rem_n, rem_c = need_net, need_comm
    out: BucketMap = {}
    for bucket in sorted(caps, key=lambda d: (d is not None, d or moment)):
        cap_n, cap_c = caps[bucket]
        take_n, take_c = min(rem_n, cap_n), min(rem_c, cap_c)
        if take_n > 0 or take_c > 0:
            out[bucket] = (-take_n, -take_c)
            rem_n -= take_n
            rem_c -= take_c
    return out


def compute_payout_targets(
    deposits: list[GameDeposit],
    payouts: list[Payout],
    eligible_rates: dict[int, dict[int, int]],
    moment: datetime,
) -> dict[int, BucketMap]:
    """Single-pass O(D + P) target bucket deductions per staff across all eligible payouts.

    Consumes net headroom even on 0%-rate deposits so spent deposits never dilute later payouts,
    and caps every maturity bucket by its deposit net/commission so no bucket goes negative.
    """
    pool_net: dict[int, int] = {}
    pool_comm: dict[int, int] = {}
    bucket_caps: dict[int, BucketMap] = {}
    ded: dict[int, list[int]] = {}
    dep_idx, total_deps = 0, len(deposits)
    for payout in payouts:
        p_rates = eligible_rates.get(payout.id)
        if not p_rates or payout.amount <= 0:
            continue
        p_time = payout.sent_at or payout.created_at or moment
        while dep_idx < total_deps and deposits[dep_idx].created_at <= p_time:
            dep = deposits[dep_idx]
            pool_net[dep.staff_id] = pool_net.get(dep.staff_id, 0) + dep.net_usd_micros
            pool_comm[dep.staff_id] = pool_comm.get(dep.staff_id, 0) + dep.commission_usd_micros
            bucket = dep.hold_until if (dep.hold_until and dep.hold_until > moment) else None
            _add_pair(
                bucket_caps.setdefault(dep.staff_id, {}),
                bucket,
                dep.net_usd_micros,
                dep.commission_usd_micros,
            )
            dep_idx += 1
        _apply_payout(payout, p_rates, pool_net, pool_comm, ded)
    return {
        sid: _target_buckets(vals[0], vals[1], bucket_caps.get(sid, {}), moment)
        for sid, vals in ded.items()
        if vals[0] > 0 or vals[1] > 0
    }


def _bucket_diffs(target: BucketMap, current: BucketMap, moment: datetime) -> list[SliceRow]:
    keys = sorted(set(target) | set(current), key=lambda d: (d is not None, d or moment))
    diffs: list[SliceRow] = []
    for bucket in keys:
        t_n, t_c = target.get(bucket, (0, 0))
        c_n, c_c = current.get(bucket, (0, 0))
        if t_n != c_n or t_c != c_c:
            diffs.append((bucket, t_n - c_n, t_c - c_c))
    return diffs


@dataclass(frozen=True)
class _ReconcileCtx:
    staff_id: int
    link_id: int | None
    canonical: int
    trigger_key: str
    payout_id: int | None
    freeze_payout: bool
    stars_out: int
    moment: datetime


def _deduct_spec(ctx: _ReconcileCtx, key: str, row: SliceRow, *, attach: bool) -> LedgerSpec:
    hold_until, s_net, s_comm = row
    return LedgerSpec(
        staff_id=ctx.staff_id,
        link_id=ctx.link_id,
        buyer_id=ctx.canonical,
        event_type="payout_deduct",
        idempotency_key=f"payrec:{ctx.staff_id}:{ctx.canonical}:{key}",
        payout_id=ctx.payout_id if attach else None,
        goods_kind="game_payout",
        method="payout",
        stars_rate_micros=ctx.stars_out if attach else 0,
        net_usd_micros=s_net,
        commission_usd_micros=s_comm,
        hold_until=hold_until,
        created_at=ctx.moment,
    )


async def _reconcile_staff_member(
    uow: Uow, ctx: _ReconcileCtx, family: list[int], target: BucketMap
) -> StaffLedger | None:
    current = await uow.staff_ledger.payout_deduct_buckets(ctx.staff_id, family, ctx.moment)
    diffs = _bucket_diffs(target, current, ctx.moment)
    if diffs:
        last: StaffLedger | None = None
        for idx, row in enumerate(diffs):
            key = f"{ctx.trigger_key}:{idx}" if len(diffs) > 1 else ctx.trigger_key
            last = await uow.staff_ledger.append(
                _deduct_spec(ctx, key, row, attach=ctx.freeze_payout and idx == 0)
            )
        return last
    if ctx.freeze_payout and await uow.staff_reports.has_flagged_game_deposit(ctx.staff_id, family):
        return await uow.staff_ledger.append(
            _deduct_spec(ctx, f"anchor:{ctx.payout_id}", (None, 0, 0), attach=True)
        )
    return None


def _build_eligible_rates(
    frozen_by_staff: dict[int, dict[int, int]],
    staff_map: dict[int, StaffMember],
    payout_id: int | None,
    stars_out: int,
) -> dict[int, dict[int, int]]:
    eligible: dict[int, dict[int, int]] = {}
    for sid, pm in frozen_by_staff.items():
        for pid, rate in pm.items():
            eligible.setdefault(pid, {})[sid] = rate
    if payout_id is not None:
        for sid, member in staff_map.items():
            if member.deduct_payouts and payout_id not in frozen_by_staff.get(sid, {}):
                eligible.setdefault(payout_id, {})[sid] = stars_out
    return eligible


async def _staff_for_family(
    uow: Uow, family: list[int], canonical: int, focus_staff_id: int | None
) -> tuple[dict[int, StaffMember], dict[int, int]]:
    attr = await uow.staff.attribution(canonical)
    ids = set(await uow.staff_reports.game_staff_ids_for_buyers(family))
    if attr is not None:
        ids.add(attr.staff_id)
    if focus_staff_id is not None:
        ids.add(focus_staff_id)
    staff_map = {s.id: s for sid in sorted(ids) if (s := await uow.staff.get(sid))}
    links = {attr.staff_id: attr.link_id} if attr is not None else {}
    return staff_map, links


async def _reconcile_family(
    uow: Uow,
    buyer_id: int,
    trigger_key: str,
    *,
    focus_staff_id: int | None = None,
    payout_id: int | None = None,
    now: datetime | None = None,
) -> StaffLedger | None:
    canonical, family = await uow.staff.buyer_family_ids(buyer_id)
    staff_map, links = await _staff_for_family(uow, family, canonical, focus_staff_id)
    if not staff_map:
        return None
    moment = now or utc_now()
    stars_out = await uow.settings.get_int("staff_stars_out_micros")
    deposits = await uow.staff_ledger.cleared_game_deposits(family)
    sent = await uow.staff_reports.sent_payouts_for_buyers(family)
    frozen = await uow.staff_reports.payout_rates_by_staff(family)
    eligible = _build_eligible_rates(frozen, staff_map, payout_id, stars_out)
    targets = compute_payout_targets(deposits, sent, eligible, moment)
    for dep in deposits:
        if dep.link_id is not None:
            links.setdefault(dep.staff_id, dep.link_id)
    result: StaffLedger | None = None
    for sid, member in staff_map.items():
        freeze = (
            payout_id is not None and member.deduct_payouts and payout_id not in frozen.get(sid, {})
        )
        ctx = _ReconcileCtx(
            sid, links.get(sid), canonical, trigger_key, payout_id, freeze, stars_out, moment
        )
        out = await _reconcile_staff_member(uow, ctx, family, targets.get(sid, {}))
        if out is not None and (focus_staff_id is None or sid == focus_staff_id):
            result = out
    return result


async def reconcile_game_payouts(
    uow: Uow,
    staff_id: int,
    buyer_id: int,
    trigger_key: str,
    *,
    payout_id: int | None = None,
    now: datetime | None = None,
) -> StaffLedger | None:
    """Reconciles game payout deductions for a buyer family (even if `deduct_payouts` is now off)."""
    return await _reconcile_family(
        uow, buyer_id, trigger_key, focus_staff_id=staff_id, payout_id=payout_id, now=now
    )


async def record_game_payout(
    uow: Uow, payout: Payout, now: datetime | None = None
) -> StaffLedger | None:
    """Reconciles game payouts on send (including approved historical guest deposits & «Уже отправил»)."""
    if payout.amount <= 0 or payout.status != "sent":
        return None
    return await _reconcile_family(
        uow, payout.user_id, f"p:{payout.id}", payout_id=payout.id, now=now
    )
