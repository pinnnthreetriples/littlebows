"""Every screen a user sees is a DB screen built with compose(): see «Editable screens» in AGENTS.md.

The check looks at handlers/user for the usual ways around it: a Rendered or html_screen made
from literal text, a compose() whose editable body is swapped for literal text, and a literal
back/cancel button (those are Button rows of the screen, so the admin can restyle them)."""

import ast
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
USER_HANDLERS = ROOT / "src" / "shop_bot" / "handlers" / "user"
BACK_MARKS = ("⬅️", "❌")
RULE = "AGENTS.md, «Editable screens»: build the screen with compose() from a DB screen"

# Only shrinks: convert a screen to compose() and remove it from here; never add.
ALLOWED = {
    ("invoice.py", "expired_screen"),  # literal body (EXPIRED/CANCELLED), «⬅️ Другой способ»
    ("invoice.py", "invoice_screen"),  # «⬅️ Другой способ» (only its look is editable)
    ("resume.py", "limit_screen"),  # literal body (the open invoices), «⬅️ Другой способ»
}


def _constants(tree: ast.Module) -> set[str]:
    names = set()
    for node in tree.body:
        if isinstance(node, ast.Assign) and isinstance(node.value, ast.Constant):
            if isinstance(node.value.value, str):
                names.update(t.id for t in node.targets if isinstance(t, ast.Name))
    return names


def _literal(node: ast.AST | None, constants: set[str]) -> bool:
    if isinstance(node, ast.Constant):
        return isinstance(node.value, str)
    if isinstance(node, ast.JoinedStr):
        return True
    return isinstance(node, ast.Name) and node.id in constants


def _name(call: ast.Call) -> str:
    func = call.func
    return func.id if isinstance(func, ast.Name) else getattr(func, "attr", "")


def _arg(call: ast.Call, keyword: str) -> ast.AST | None:
    found = [k.value for k in call.keywords if k.arg == keyword]
    return found[0] if found else (call.args[0] if call.args else None)


def _problem(call: ast.Call, constants: set[str]) -> str | None:
    name = _name(call)
    if name == "html_screen":
        return "html_screen() of literal HTML"
    if name == "Rendered" and _literal(_arg(call, "text"), constants):
        return "Rendered(text=<literal>)"
    if name == "compose":
        body = next((k.value for k in call.keywords if k.arg == "body"), None)
        if isinstance(body, ast.Tuple) and body.elts and _literal(body.elts[0], constants):
            return "compose(body=<literal>) hides the editable text"
    if name in ("cb", "BtnSpec"):
        label = _arg(call, "text")
        if isinstance(label, ast.Constant) and str(label.value).startswith(BACK_MARKS):
            return f"literal back/cancel button {label.value!r}"
    return None


def _found() -> dict[tuple[str, str], list[str]]:
    found: dict[tuple[str, str], list[str]] = {}
    for path in sorted(USER_HANDLERS.glob("*.py")):
        tree = ast.parse(path.read_text(encoding="utf-8"))
        constants = _constants(tree)
        for top in tree.body:  # a top-level function, or "<module>" for anything else
            owner = getattr(top, "name", "<module>")
            for node in ast.walk(top):
                problem = isinstance(node, ast.Call) and _problem(node, constants)
                if problem:
                    found.setdefault((path.name, owner), []).append(f"{node.lineno}: {problem}")
    return found


def test_user_screens_are_editable_db_screens() -> None:
    new = {key: lines for key, lines in _found().items() if key not in ALLOWED}
    assert not new, f"{RULE}. Hardcoded screen parts: {new}"


def test_the_allowlist_only_names_screens_still_hardcoded() -> None:
    stale = ALLOWED - set(_found())
    assert not stale, f"Already converted, remove from ALLOWED: {sorted(stale)}"
