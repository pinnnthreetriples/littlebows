"""Order-independent, policy-frozen, per-link & hold-bucket exact game payout reconciliation."""

from dataclasses import dataclass
from datetime import datetime

from shop_bot.db.models.room import Payout
from shop_bot.db.models.staff import StaffLedger, StaffMember
from shop_bot.repos.staff_ledger import GameDeposit, LedgerSpec
from shop_bot.repos.uow import Uow
from shop_bot.services.lifetime import utc_now

DepositKey = tuple[int, int | None]  # (staff_id, link_id)
BucketKey = tuple[int | None, datetime | None]  # (link_id, hold_until)
HoldMap = dict[datetime | None, tuple[int, int]]
BucketMap = dict[BucketKey, tuple[int, int]]
SliceRow = tuple[int | None, datetime | None, int, int]
PolicyMap = dict[int, dict[int, tuple[bool, int]]]


def _dep_sort_key(key: DepositKey) -> tuple[int, int]:
    return (key[0], -1 if key[1] is None else key[1])


def _bucket_sort_key(key: BucketKey, moment: datetime) -> tuple[int, bool, datetime]:
    link_id, hold = key
    return (-1 if link_id is None else link_id, hold is not None, hold or moment)


def _add_hold(mapping: HoldMap, key: datetime | None, net: int, comm: int) -> None:
    prev_n, prev_c = mapping.get(key, (0, 0))
    mapping[key] = (prev_n + net, prev_c + comm)


def _charge_key(
    key: DepositKey,
    take_net: int,
    pool_net: dict[DepositKey, int],
    pool_comm: dict[DepositKey, int],
    ded: dict[DepositKey, list[int]],
) -> None:
    rem_n, rem_c = pool_net[key], pool_comm[key]
    take_c = min((take_net * rem_c + rem_n // 2) // rem_n, rem_c) if rem_c > 0 else 0
    pool_net[key] = rem_n - take_net
    pool_comm[key] = rem_c - take_c
    slot = ded.setdefault(key, [0, 0])
    slot[0] += take_net
    slot[1] += take_c


def _apply_payout(
    payout: Payout,
    p_rates: dict[int, int],
    pool_net: dict[DepositKey, int],
    pool_comm: dict[DepositKey, int],
    ded: dict[DepositKey, list[int]],
) -> None:
    active = [k for k in sorted(pool_net, key=_dep_sort_key) if k[0] in p_rates and pool_net[k] > 0]
    if not active or payout.amount <= 0:
        return
    if len(active) == 1:
        key = active[0]
        take = min(payout.amount * p_rates[key[0]], pool_net[key])
        _charge_key(key, take, pool_net, pool_comm, ded)
        return
    total_avail = sum(pool_net[k] for k in active)
    rem_take = min(payout.amount * p_rates[active[0][0]], total_avail)
    total_pool = total_avail
    for idx, key in enumerate(active):
        if rem_take <= 0:
            break
        orig = pool_net[key]
        share = (
            min(rem_take, orig)
            if idx == len(active) - 1
            else min((rem_take * orig + total_pool // 2) // total_pool, orig)
        )
        if share > 0:
            _charge_key(key, share, pool_net, pool_comm, ded)
            rem_take -= share
        total_pool -= orig


def _fill_target_buckets(
    out: BucketMap, link_id: int | None, vals: list[int], caps: HoldMap, moment: datetime
) -> None:
    """Distributes deductions for one (staff, link) in maturity order (`None` first, then holds)."""
    rem_n, rem_c = vals[0], vals[1]
    for hold in sorted(caps, key=lambda d: (d is not None, d or moment)):
        cap_n, cap_c = caps[hold]
        take_n, take_c = min(rem_n, cap_n), min(rem_c, cap_c)
        if take_n > 0 or take_c > 0:
            out[(link_id, hold)] = (-take_n, -take_c)
            rem_n -= take_n
            rem_c -= take_c


def compute_payout_targets(
    deposits: list[GameDeposit],
    payouts: list[Payout],
    eligible_rates: dict[int, dict[int, int]],
    moment: datetime,
) -> dict[int, BucketMap]:
    """Single-pass O(D + P) target deductions per `(staff, link_id, hold_until)` bucket."""
    pool_net: dict[DepositKey, int] = {}
    pool_comm: dict[DepositKey, int] = {}
    bucket_caps: dict[DepositKey, HoldMap] = {}
    ded: dict[DepositKey, list[int]] = {}
    dep_idx, total_deps = 0, len(deposits)
    for payout in payouts:
        p_rates = eligible_rates.get(payout.id)
        if not p_rates or payout.amount <= 0:
            continue
        p_time = payout.sent_at or payout.created_at or moment
        while dep_idx < total_deps and deposits[dep_idx].created_at <= p_time:
            dep = deposits[dep_idx]
            key = (dep.staff_id, dep.link_id)
            pool_net[key] = pool_net.get(key, 0) + dep.net_usd_micros
            pool_comm[key] = pool_comm.get(key, 0) + dep.commission_usd_micros
            hold = dep.hold_until if (dep.hold_until and dep.hold_until > moment) else None
            _add_hold(
                bucket_caps.setdefault(key, {}), hold, dep.net_usd_micros, dep.commission_usd_micros
            )
            dep_idx += 1
        _apply_payout(payout, p_rates, pool_net, pool_comm, ded)
    result: dict[int, BucketMap] = {}
    for (sid, lid), vals in ded.items():
        if vals[0] > 0 or vals[1] > 0:
            _fill_target_buckets(
                result.setdefault(sid, {}), lid, vals, bucket_caps[(sid, lid)], moment
            )
    return result


def _bucket_diffs(target: BucketMap, current: BucketMap, moment: datetime) -> list[SliceRow]:
    keys = sorted(set(target) | set(current), key=lambda k: _bucket_sort_key(k, moment))
    diffs: list[SliceRow] = []
    for key in keys:
        t_n, t_c = target.get(key, (0, 0))
        c_n, c_c = current.get(key, (0, 0))
        if t_n != c_n or t_c != c_c:
            diffs.append((key[0], key[1], t_n - c_n, t_c - c_c))
    return diffs


@dataclass(frozen=True)
class _ReconcileCtx:
    staff_id: int
    canonical: int
    trigger_key: str
    payout_id: int | None
    rate_micros: int
    moment: datetime


def _deduct_spec(ctx: _ReconcileCtx, key: str, row: SliceRow, *, attach: bool) -> LedgerSpec:
    link_id, hold_until, s_net, s_comm = row
    return LedgerSpec(
        staff_id=ctx.staff_id,
        link_id=link_id,
        buyer_id=ctx.canonical,
        event_type="payout_deduct",
        idempotency_key=f"payrec:{ctx.staff_id}:{ctx.canonical}:{key}",
        payout_id=ctx.payout_id if attach else None,
        goods_kind="game_payout",
        method="payout",
        stars_rate_micros=ctx.rate_micros if attach else 0,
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
    last: StaffLedger | None = None
    for idx, row in enumerate(diffs):
        key = f"{ctx.trigger_key}:{idx}" if len(diffs) > 1 else ctx.trigger_key
        attach = ctx.payout_id is not None and idx == 0
        last = await uow.staff_ledger.append(_deduct_spec(ctx, key, row, attach=attach))
    return last


def _build_eligible_rates(
    policies: PolicyMap, legacy_by_staff: dict[int, dict[int, int]]
) -> dict[int, dict[int, int]]:
    """Uses frozen `staff_payout_policies`; falls back to legacy ledger rates only when absent."""
    eligible: dict[int, dict[int, int]] = {}
    for sid, pm in legacy_by_staff.items():
        for pid, rate in pm.items():
            if sid not in policies.get(pid, {}):
                eligible.setdefault(pid, {})[sid] = rate
    for pid, staff_policies in policies.items():
        for sid, (deduct, rate) in staff_policies.items():
            if deduct:
                eligible.setdefault(pid, {})[sid] = rate
    return eligible


async def _staff_for_family(
    uow: Uow, family: list[int], canonical: int, extra_ids: set[int]
) -> dict[int, StaffMember]:
    attr = await uow.staff.attribution(canonical)
    ids = set(await uow.staff_reports.game_staff_ids_for_buyers(family)) | extra_ids
    if attr is not None:
        ids.add(attr.staff_id)
    return {s.id: s for sid in sorted(ids) if (s := await uow.staff.get(sid))}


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
    sent = await uow.staff_reports.sent_payouts_for_buyers(family)
    sent_ids = [p.id for p in sent]
    policies = await uow.staff_reports.payout_policies_for_payouts(sent_ids)
    extra = {sid for sm in policies.values() for sid in sm}
    if focus_staff_id is not None:
        extra.add(focus_staff_id)
    staff_map = await _staff_for_family(uow, family, canonical, extra)
    if not staff_map:
        return None
    moment = now or utc_now()
    stars_out = await uow.settings.get_int("staff_stars_out_micros")
    legacy = await uow.staff_reports.payout_rates_by_staff(family)
    if payout_id is not None:
        for sid, member in staff_map.items():
            sid_legacy = legacy.get(sid)
            old_rate = sid_legacy.get(payout_id) if sid_legacy is not None else None
            deduct_flag = True if old_rate else member.deduct_payouts
            rate_val = old_rate if old_rate else stars_out
            await uow.staff_ledger.record_payout_policy(
                payout_id, sid, deduct_flag, rate_val, moment
            )
        policies = await uow.staff_reports.payout_policies_for_payouts(sent_ids)
    deposits = await uow.staff_ledger.cleared_game_deposits(family)
    eligible = _build_eligible_rates(policies, legacy)
    targets = compute_payout_targets(deposits, sent, eligible, moment)
    p_policies = policies.get(payout_id) if payout_id is not None else None
    result: StaffLedger | None = None
    for sid in staff_map:
        p_info = p_policies.get(sid) if p_policies is not None else None
        rate = p_info[1] if (p_info is not None and p_info[0]) else 0
        pid = payout_id if (p_info is not None and p_info[0]) else None
        ctx = _ReconcileCtx(sid, canonical, trigger_key, pid, rate, moment)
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
    """Reconciles game payout deductions using frozen per-payout policy snapshots."""
    return await _reconcile_family(
        uow, buyer_id, trigger_key, focus_staff_id=staff_id, payout_id=payout_id, now=now
    )


async def record_game_payout(
    uow: Uow, payout: Payout, now: datetime | None = None
) -> StaffLedger | None:
    """Freezes policy & FX snapshots for every affected staff member and reconciles deductions."""
    if payout.amount <= 0 or payout.status != "sent":
        return None
    return await _reconcile_family(
        uow, payout.user_id, f"p:{payout.id}", payout_id=payout.id, now=now
    )
