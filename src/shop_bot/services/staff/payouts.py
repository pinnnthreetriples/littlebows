"""Owner payroll operations: atomic salary payouts, manual adjustments, and review resolution."""

import secrets
from datetime import datetime

from shop_bot.db.models.staff import StaffLedger
from shop_bot.repos.staff_ledger import GAME_GOODS, LedgerSpec
from shop_bot.repos.uow import Uow
from shop_bot.services import admin_journal
from shop_bot.services.errors import Notice
from shop_bot.services.lifetime import utc_now
from shop_bot.services.staff.accounting import reconcile_game_payouts
from shop_bot.services.staff.reports import fmt_usd_precise


async def resolve_review(
    uow: Uow, entry_id: int, *, approve: bool, now: datetime | None = None
) -> bool:
    """Main admin approves or rejects a flagged commission row, reconciling game payouts."""
    entry = await uow.staff_ledger.get(entry_id)
    if entry is None or not entry.review_flag or entry.review_state:
        return False
    target = "approved" if approve else "rejected"
    if not await uow.staff_ledger.mark_review_state(entry.id, target):
        return False
    moment = now or utc_now()
    if not approve:
        await uow.staff_ledger.append(
            LedgerSpec(
                staff_id=entry.staff_id,
                link_id=entry.link_id,
                buyer_id=entry.buyer_id,
                event_type="void",
                idempotency_key=f"void:{entry.id}",
                invoice_id=entry.invoice_id,
                parent_entry_id=entry.id,
                goods_kind=entry.goods_kind,
                method=entry.method,
                net_usd_micros=-entry.net_usd_micros,
                commission_usd_micros=-entry.commission_usd_micros,
                review_flag=entry.review_flag,
                review_state="rejected",
                note="отклонено при проверке",
                created_at=moment,
            )
        )
    elif entry.goods_kind in GAME_GOODS and entry.buyer_id is not None:
        await reconcile_game_payouts(
            uow, entry.staff_id, entry.buyer_id, f"rev:{entry.id}", now=moment
        )
    verb = "одобрено" if approve else "отклонено"
    admin_journal.note(uow, uow.actor, "staff_review", f"запись №{entry.id}: {verb}")
    return True


async def pay_salary(
    uow: Uow,
    staff_id: int,
    amount_micros: int,
    note: str = "",
    now: datetime | None = None,
    *,
    expected_version: int | None = None,
    expected_available: int | None = None,
) -> StaffLedger:
    """Atomically records an external salary payout against available balance."""
    if amount_micros <= 0:
        raise Notice("Сумма выплаты должна быть больше нуля.")
    staff = await uow.staff.get(staff_id)
    if staff is None:
        raise Notice("Сотрудник не найден.")
    if expected_version is not None and staff.payout_version != expected_version:
        raise Notice("Баланс или статус выплаты изменился — проверьте актуальную сумму.")
    moment = now or utc_now()
    bal = await uow.staff_ledger.balances(staff.id, moment)
    if expected_available is not None and bal.available_micros != expected_available:
        raise Notice("Доступная сумма изменилась — обновите экран и подтвердите заново.")
    if amount_micros > bal.available_micros:
        raise Notice("Недостаточно средств в «К выплате».")
    if not await uow.staff.bump_payout_version(staff.id, staff.payout_version):
        raise Notice("Выплата уже выполняется, обновите экран.")
    await uow.refresh(staff)
    bal = await uow.staff_ledger.balances(staff.id, moment)
    if expected_available is not None and bal.available_micros != expected_available:
        raise Notice("Доступная сумма изменилась — обновите экран и подтвердите заново.")
    if amount_micros > bal.available_micros:
        raise Notice("Недостаточно средств в «К выплате».")
    entry = await uow.staff_ledger.append(
        LedgerSpec(
            staff_id=staff.id,
            event_type="salary_payout",
            idempotency_key=f"salary:{staff.id}:{staff.payout_version}:{secrets.token_hex(4)}",
            method="manual",
            commission_usd_micros=-amount_micros,
            note=note,
            created_at=moment,
        )
    )
    if entry is None:
        raise Notice("Не удалось записать выплату, попробуйте снова.")
    admin_journal.note(
        uow, uow.actor, "staff_payout", f"{staff.name}: {fmt_usd_precise(amount_micros)}"
    )
    return entry


async def manual_adjust(
    uow: Uow, staff_id: int, amount_micros: int, note: str, now: datetime | None = None
) -> StaffLedger:
    """Adds a signed manual adjustment (bonus or clawback) immediately to available balance."""
    if amount_micros == 0:
        raise Notice("Сумма корректировки не может быть нулевой.")
    staff = await uow.staff.get(staff_id)
    if staff is None:
        raise Notice("Сотрудник не найден.")
    entry = await uow.staff_ledger.append(
        LedgerSpec(
            staff_id=staff.id,
            event_type="adjust",
            idempotency_key=f"adjust:{staff.id}:{secrets.token_hex(8)}",
            method="manual",
            commission_usd_micros=amount_micros,
            note=note,
            created_at=now or utc_now(),
        )
    )
    if entry is None:
        raise Notice("Не удалось записать корректировку, попробуйте снова.")
    admin_journal.note(
        uow,
        uow.actor,
        "staff_adjust",
        f"{staff.name}: {fmt_usd_precise(amount_micros, signed=True)} ({note})",
    )
    return entry
