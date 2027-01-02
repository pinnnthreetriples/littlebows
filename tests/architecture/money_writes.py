"""Finds the writes of a player's money in a module's source, for test_money_doors.py.

Seen: assignment (also `+=` and setattr), `.values(...)`, the model's constructor. Not seen: raw
SQL, rows given to `execute` beside the statement, the generic move of a guest's rows
(services/web_guests.py `_move`)."""

import ast
from collections.abc import Iterator

ANY = "*"  # the column's name is computed: `.values(**values)`, `.values({column: …})`

COLUMNS = {
    "User": {
        *("game_stars", "game_stars_out", "bonus_tries", "game_tries", "game_keys"),
        *("account_tries", "account_stars"),
    },
    "StarMove": {"amount"},
    "TryKeyMove": {"amount"},
    "StaffLedger": {"commission_usd_micros"},
    "Invoice": {"status", "cents", "stars"},
    "StarsPayment": {"status", "total_amount"},
    "PromoCode": {
        *("percent", "uses", "max_uses", "per_user"),
        *("owner_id", "active", "expires_at"),
    },
    "PersonalDiscount": {"promo_id"},
}
# `x.status = …` does not say whose status it is: it counts as the model's when the module names one
# of these words, unless `x` is called as in OTHERS. The columns of `users` have names of their own.
WORDS = {
    "StarMove": {"StarMove"},
    "TryKeyMove": {"TryKeyMove"},
    "StaffLedger": {"StaffLedger"},
    "Invoice": {"Invoice", "invoices", "invoice"},
    "StarsPayment": {"StarsPayment", "stars_payments"},
    "PromoCode": {"PromoCode", "promos", "promo"},
    "PersonalDiscount": {"PersonalDiscount"},
}
OTHERS = {"Invoice": {"order", "payment", "rows"}, "PromoCode": {"entry"}}
CALLED = {"User": "user", "Invoice": "invoice", "StarsPayment": "payment", "PromoCode": "promo"}


def _names(node: ast.AST) -> set[str]:
    found = {
        n.attr if isinstance(n, ast.Attribute) else getattr(n, "id", "") for n in ast.walk(node)
    }
    return found | {n.name for n in ast.walk(node) if isinstance(n, ast.alias)}


def _tables(node: ast.AST, stmts: dict[str, set[str]]) -> set[str]:
    """The model behind an expression: of its update(), its insert() or its constructor."""
    found: set[str] = set()
    for n in ast.walk(node):
        if isinstance(n, ast.Call) and n.args and _called(n) in ("update", "insert"):
            found |= _names(n.args[0])
        elif isinstance(n, ast.Call) and _called(n) in COLUMNS:
            found.add(_called(n))
        elif isinstance(n, ast.Name):
            found |= stmts.get(n.id, set())
    return found


def _called(call: ast.Call) -> str:
    return getattr(call.func, "attr", "") or getattr(call.func, "id", "")


def _keys(call: ast.Call) -> set[str]:
    """The columns named in the call: keywords and the keys of dicts."""
    keys: set[str] = {k.arg or ANY for k in call.keywords}
    for key in (key for d in call.args if isinstance(d, ast.Dict) for key in d.keys):
        text = key.value if isinstance(key, ast.Constant) else getattr(key, "attr", ANY)
        keys.add(str(text))
    return keys


def _guess(target: ast.AST, column: str, words: set[str]) -> Iterator[str]:
    """The models whose column `target.column = …` may be."""
    root = _names(target)
    for model, columns in COLUMNS.items():
        if column == ANY and any(CALLED.get(model, ANY) in name.lower() for name in root):
            yield model
        elif column in columns and not root & OTHERS.get(model, set()):
            if model == "User" or WORDS[model] & words:
                yield model


def writes(tree: ast.Module) -> Iterator[tuple[int, str]]:
    """(line, «Model.column») of every write of a protected column."""
    words, stmts = _names(tree), dict[str, set[str]]()
    nodes = [n for n in ast.walk(tree) if isinstance(n, ast.Assign | ast.Attribute | ast.Call)]
    for node in sorted(nodes, key=lambda n: n.lineno):
        models: set[str] = set()
        keys: set[str] = set()
        if isinstance(node, ast.Assign):  # `stmt = update(…)`, given its values later
            tables = _tables(node.value, stmts)
            stmts |= {t.id: tables for t in node.targets if isinstance(t, ast.Name)}
        elif isinstance(node, ast.Attribute):
            if isinstance(node.ctx, ast.Store):
                known = _tables(node.value, stmts) & set(COLUMNS)
                keys, models = {node.attr}, known or set(_guess(node.value, node.attr, words))
        elif _called(node) == "setattr" and len(node.args) == 3:
            name = node.args[1]
            keys = {str(name.value) if isinstance(name, ast.Constant) else ANY}
            models = set(_guess(node.args[0], *keys, words))
        elif _called(node) == "values" and (keys := _keys(node)):
            tables = _tables(node.func, stmts)
            models = tables & set(COLUMNS)
            if not tables:
                models = {m for key in keys for m in _guess(node.func, key, words)}
        elif _called(node) in COLUMNS:
            keys, models = _keys(node), {_called(node)}
        for model in models:
            yield from ((node.lineno, f"{model}.{k}") for k in keys & {*COLUMNS[model], ANY})
