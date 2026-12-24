"""The shapes of the game's API (`services/games/shapes`) against what the server really answers, and
the JSON schema made of them, which the game's types come from (test_next_game_contract.py,
test_server_schema.py)."""

import json
import re
from importlib import import_module
from pathlib import Path
from pkgutil import iter_modules
from typing import Any, is_typeddict

from pydantic import TypeAdapter, ValidationError
from pydantic.json_schema import GenerateJsonSchema

from shop_bot.services.games import shapes

GAME = Path(__file__).parents[2] / "prototypes" / "minigames-next"
SCHEMA = GAME / "server.schema.json"
CALLS = GAME / "src" / "services" / "game"


def _described() -> dict[str, Any]:
    """Every shape of the package by its name."""
    modules = [import_module(f"{shapes.__name__}.{m.name}") for m in iter_modules(shapes.__path__)]
    found = [one for module in modules for one in vars(module).values() if is_typeddict(one)]
    return {one.__name__: one for one in found}


SHAPES = _described()


# ---- the check of a real answer ----
def check(value: Any, name: str) -> None:
    """`value` fits the shape `name` to the letter: no field more, none missing, no other type."""
    try:
        TypeAdapter(SHAPES[name]).validate_python(value, strict=True)
    except ValidationError as error:
        problems = [
            f"{'.'.join([name, *map(str, found['loc'])])}: {found['msg']}, got {found['input']!r}"
            for found in error.errors()
        ]
        raise AssertionError(
            "the server's answer does not fit its shape:\n" + "\n".join(problems)
        ) from None


def check_answer(value: Any, path: str) -> None:
    """`value` fits the shape the game reads the answer of `path` by: the T of its `call<T>("/api/…")`."""
    calls = "\n".join(part.read_text(encoding="utf-8") for part in sorted(CALLS.glob("*.ts")))
    asked = re.search(rf'\b(?:call|once|paid)<(\w+)>\("{re.escape(path)}"', calls)
    assert asked, f"the game asks for no {path} by a named shape"
    check(value, asked.group(1))


# ---- the schema of the shapes ----
class _Plain(GenerateJsonSchema):
    """No title on a field: json-schema-to-typescript makes a type of its own of each."""

    def field_title_should_be_set(self, schema: Any) -> bool:
        return False


def schema() -> str:
    """The text of server.schema.json."""
    adapters = [(name, "serialization", TypeAdapter(SHAPES[name])) for name in sorted(SHAPES)]
    _, made = TypeAdapter.json_schemas(adapters, title="Server", schema_generator=_Plain)
    return json.dumps(made, indent=2, ensure_ascii=False) + "\n"


# ---- the mocks of the page's tests (tests/bot/tg.ts) ----
MOCKED = GAME / "tests" / "bot" / "server-shape.json"
KINDS = {type(None): "null", bool: "boolean", int: "number", float: "number", str: "string"}


def kinds(value: Any, path: str) -> dict[str, str]:
    """Every field of `value` by its path with its JSON kind; the items of a list share one path
    (kinds that differ are joined). tests/bot/contract.spec.ts does the same with the mocks."""
    found: dict[str, set[str]] = {}

    def visit(one: Any, at: str) -> None:
        kind = "object" if isinstance(one, dict) else "array" if isinstance(one, list) else ""
        kind = kind or KINDS[type(one)]
        found.setdefault(at, set()).add(kind)
        if isinstance(one, dict):
            for key, inner in one.items():
                visit(inner, f"{at}.{key}")
        elif isinstance(one, list):
            for inner in one:
                visit(inner, f"{at}[]")

    visit(value, path)
    return {at: "|".join(sorted(names)) for at, names in sorted(found.items())}
