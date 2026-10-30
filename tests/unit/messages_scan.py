"""Finds every message the code translates: t("..."), mark("...") and to_client(..., "...")."""

import ast
from pathlib import Path

SRC = Path(__file__).resolve().parents[2] / "src" / "shop_bot"


def _first_text(call: ast.Call) -> ast.expr | None:
    name = getattr(call.func, "id", None) or getattr(call.func, "attr", None)
    if name in ("t", "mark") and call.args:
        return call.args[0]
    if name == "to_client" and len(call.args) >= 4:
        return call.args[3]
    return None


def message_keys() -> dict[str, str]:
    """Every literal message -> where it is, for the error text."""
    found: dict[str, str] = {}
    for path in sorted(SRC.rglob("*.py")):
        for node in ast.walk(ast.parse(path.read_text(encoding="utf-8"))):
            if not isinstance(node, ast.Call):
                continue
            arg = _first_text(node)
            if isinstance(arg, ast.Constant) and isinstance(arg.value, str):
                found.setdefault(arg.value, f"{path.relative_to(SRC).as_posix()}:{node.lineno}")
    return found
