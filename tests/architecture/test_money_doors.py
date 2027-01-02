"""A player's money is written only by the modules that keep it right: each protected column has
its doors in ALLOWED, and a write anywhere else fails here. What counts as a write: money_writes.py."""

import ast
from pathlib import Path

import pytest

from tests.architecture.money_writes import writes

SRC = Path(__file__).resolve().parents[2] / "src" / "shop_bot"
INSTEAD = {
    "User": "uow.wallet.change / add_keys / take_key, uow.users.add_tries / take_try / take_tries",
    "StarMove": "uow.wallet.change: it writes the balance and its ledger row together",
    "TryKeyMove": "the doors of the keys and tries (see User): they write the row themselves",
    "StaffLedger": "uow.staff_ledger.append: the single append-only door for staff payroll",
    "Invoice": "checkout.open_invoice to make one, uow.invoices.claim to move its status",
    "StarsPayment": "stars_paid.save to record one, uow.stars_payments.claim to settle it",
    "PromoCode": "uow.promos.issue for a personal code, uow.promos.consume / release for its uses",
    "PersonalDiscount": "personal_discount.grant",
}

MERGE = "a guest's account joins a Telegram one, its ledger rows too; to be moved"
TERMS = "the admin's editor of a code's terms"
VOID = "voids the code of a message that did not arrive"
ALLOWED: dict[str, dict[str, str]] = {
    "User.game_stars": {"repos/wallet.py": "the door", "services/web_guests.py": MERGE},
    "User.game_stars_out": {"repos/wallet.py": "the door", "services/web_guests.py": MERGE},
    "User.game_keys": {"repos/wallet.py": "the door", "services/web_guests.py": MERGE},
    "User.game_tries": {"repos/users.py": "the door", "services/web_guests.py": MERGE},
    "User.bonus_tries": {"repos/users.py": "the door", "services/web_guests.py": MERGE},
    "User.account_tries": {"repos/users.py": "the door"},  # a guest has none: nothing to merge
    "User.account_stars": {"repos/users.py": "the door"},
    "User.*": {"repos/users.py": "the door: one of the two columns of tries"},
    "StarMove.amount": {"repos/wallet.py": "the door"},
    "TryKeyMove.amount": {"repos/try_key_moves.py": "the door"},
    "StaffLedger.commission_usd_micros": {"repos/staff_ledger.py": "the door"},
    "Invoice.status": {
        "repos/invoices.py": "the door",
        "services/checkout.py": "a free purchase is made paid",
        "services/fulfil.py": "the claimed invoice waits for its videos",
        "services/invoice_hold.py": "no link from the provider; to be moved: not conditional",
    },
    "Invoice.*": {"repos/invoices.py": "the door: claim"},
    "Invoice.cents": {"services/checkout.py": "the door: the price is frozen here"},
    "Invoice.stars": {"services/checkout.py": "the door: the price is frozen here"},
    "StarsPayment.status": {
        "repos/stars_payments.py": "the door",
        "services/stars_settle.py": "a claimed payment that fits no invoice",
        "services/stars_paid.py": "the first status of a payment",
        "services/stars_refund.py": "a refund that came before its payment",
    },
    "StarsPayment.total_amount": {
        "services/stars_paid.py": "the door",
        "services/stars_refund.py": "a refund that came before its payment",
    },
    "PromoCode.uses": {"repos/promos.py": "the door"},
    "PromoCode.owner_id": {
        "repos/promos.py": "the door",
        "services/web_guest_ids.py": "a guest's codes come along",
    },
    "PromoCode.active": {
        "repos/promos.py": "the door",
        "handlers/admin/promo_wizard.py": TERMS,
        "handlers/admin/promos.py": TERMS,
        "services/notices/delivery.py": VOID,
    },
    **{
        f"PromoCode.{name}": {
            "repos/promos.py": "the door",
            "handlers/admin/promo_wizard.py": TERMS,
        }
        for name in ("percent", "max_uses", "per_user", "expires_at")
    },
    "PromoCode.*": {"handlers/admin/promo_wizard.py": TERMS},
    "PersonalDiscount.promo_id": {"repos/discounts.py": "the door"},
}


def test_money_is_written_only_by_its_doors() -> None:
    found: dict[str, set[str]] = {}
    strays = []
    for path in sorted(SRC.rglob("*.py")):
        module = path.relative_to(SRC).as_posix()
        for line, column in writes(ast.parse(path.read_text(encoding="utf-8"))):
            found.setdefault(column, set()).add(module)
            if module not in ALLOWED.get(column, {}):
                call = INSTEAD[column.split(".")[0]]
                strays.append(f"{module}:{line} writes {column}: call {call}")
    assert not strays, "\n".join(strays)
    assert found == {column: set(doors) for column, doors in ALLOWED.items()}, (
        "drop it from ALLOWED"
    )


@pytest.mark.parametrize(
    ("source", "column"),
    [
        ("user.game_tries = 5", "User.game_tries"),
        ("ctx.user.game_stars += 5", "User.game_stars"),
        ("invoice.status, x = 'paid', 1", "Invoice.status"),
        ("row = await uow.invoices.get(1)\nrow.status = 'paid'", "Invoice.status"),
        ("setattr(user, 'game_keys', 5)", "User.game_keys"),
        ("setattr(user, name, 5)", "User.*"),
        ("update(Invoice).where(Invoice.id == 1).values(status='paid')", "Invoice.status"),
        ("s = update(User)\ns = s.where(a)\ns.values({User.game_keys: 5})", "User.game_keys"),
        ("insert(StarMove).values({'amount': 5})", "StarMove.amount"),
        ("update(Invoice).values(**values)", "Invoice.*"),
        ("update(User).values({column: column + 1})", "User.*"),
        ("row = StarsPayment(id=1)\nrow.status = 'new'\ninvoice = 1", "StarsPayment.status"),
        ("StarMove(user_id=1, amount=5)", "StarMove.amount"),
        ("TryKeyMove(user_id=1, amount=5)", "TryKeyMove.amount"),
        ("update(TryKeyMove).values(amount=5)", "TryKeyMove.amount"),
        ("shop.PromoCode(percent=50)", "PromoCode.percent"),
    ],
)
def test_a_write_is_seen(source: str, column: str) -> None:
    assert [name for _, name in writes(ast.parse(source))] == [column]


@pytest.mark.parametrize(
    "source",
    [
        "left = user.game_stars + 5",
        "select(Invoice).where(Invoice.status == 'paid')",
        "update(User).where(User.game_stars > 5).values(lang='ru')",
        "invoice = 1\norder.status = 'paid'",
        "invoice = 1\nupdate(Order).values(status='paid')",
        "claim(invoice.id, status='paid')",
        "prices.values()",
    ],
)
def test_reading_and_other_tables_are_not(source: str) -> None:
    assert not list(writes(ast.parse(source)))
