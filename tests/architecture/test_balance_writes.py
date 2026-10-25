"""users.balance_cents moves only through UserRepo.add_balance, which also writes the journal."""

import ast
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
SRC = ROOT / "src" / "shop_bot"
OWNER = SRC / "repos" / "users.py"
MODEL = SRC / "db" / "models" / "shop.py"
OTHERS = [p for p in sorted(SRC.rglob("*.py")) if p != OWNER]


def _rel(path: Path) -> str:
    return path.relative_to(ROOT).as_posix()


def _is_balance(node: ast.AST) -> bool:
    return isinstance(node, ast.Attribute) and node.attr == "balance_cents"


def _violations(path: Path) -> list[str]:
    found = []
    for node in ast.walk(ast.parse(path.read_text(encoding="utf-8"))):
        targets = (
            node.targets
            if isinstance(node, ast.Assign)
            else [node.target]
            if isinstance(node, ast.AugAssign)
            else []
        )
        if any(_is_balance(t) for t in targets):
            found.append(f"{node.lineno}: assigns .balance_cents")
        if isinstance(node, ast.keyword) and node.arg == "balance_cents":
            found.append(f"{node.value.lineno}: passes balance_cents=")
        if isinstance(node, ast.Constant) and node.value in ("balance_cents", "ref_earned_cents"):
            if path != MODEL:  # the column definition itself is a name, never a string
                found.append(f"{node.lineno}: names the column as a string")
        if isinstance(node, ast.Call) and getattr(node.func, "id", None) == "BalanceOp":
            found.append(f"{node.lineno}: creates a BalanceOp")
    return found


@pytest.mark.parametrize("path", OTHERS, ids=_rel)
def test_only_the_users_repo_writes_the_balance(path: Path) -> None:
    assert _violations(path) == [], (
        f"{_rel(path)} changes the balance outside UserRepo.add_balance: "
        "the movement would not reach the journal"
    )


def test_the_detector_sees_a_direct_write(tmp_path: Path) -> None:
    sample = tmp_path / "bad.py"
    sample.write_text(
        "user.balance_cents -= 5\nupdate(User).values(balance_cents=1)\nBalanceOp(user_id=1)\n",
        encoding="utf-8",
    )
    assert len(_violations(sample)) == 3
