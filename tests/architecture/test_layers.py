"""The parts of the bot depend on each other in one direction (AGENTS.md, «Parts of the bot»): a part
imports only the parts below it. An import counts wherever it is written, inside a function and
under TYPE_CHECKING too: a circle hidden there is still a circle.

Modules are named from `shop_bot`, and a package by its file: `handlers.ui`, `handlers.__init__`."""

import ast
from collections.abc import Iterable, Iterator
from functools import cache
from pathlib import Path

import pytest

SRC = Path(__file__).resolve().parents[2] / "src" / "shop_bot"
MODULES = {".".join(path.relative_to(SRC).with_suffix("").parts) for path in SRC.rglob("*.py")}

# Top to bottom. A module belongs to the longest name here that it starts with.
LEVELS = (
    {"main", "__main__", "restore", "webapp.server"},  # put the parts together: import anything
    {
        "handlers.__init__",
        "handlers.admin",
        "handlers.staff",
        "handlers.user",
        "handlers",
    }  # the screens
    | {"middlewares", "webchat", "webapp"},
    {"services"},  # the rules
    {"payments", "keyboards"},
    {"repos"},
    {"db", "config", "analytics", "sentry", "anon", "redact"},
    {"__init__"},  # shop_bot itself: empty
)
LEVEL = {part: number for number, parts in enumerate(LEVELS) for part in parts}
# Inside a level the parts do not import each other, except these: (importer, imported).
SIDEWAYS = {
    *(
        ("handlers.__init__", part)
        for part in ("handlers.admin", "handlers.staff", "handlers.user", "handlers")
    ),
    *(
        ("handlers.admin", "handlers"),
        ("handlers.staff", "handlers"),
        ("handlers.user", "handlers"),
        ("webchat", "webapp"),
    ),
    *(("analytics", part) for part in ("anon", "config", "db")),
    *(("sentry", part) for part in ("anon", "config", "redact")),
}
# What `repos` and `keyboards` may take from above: words and arithmetic that know nothing of the
# bot but each other and PURE_BELOW, so no circle can close through them.
PURE = {
    *("services.channel_posts", "services.entities", "services.errors"),
    *("services.identity", "services.i18n", "services.lifetime", "services.games.policy"),
    *("services.funnel", "services.render", "services.rich", "keyboards.callbacks"),
    *("services.seed_data", "services.seed_buttons", "services.seed_games_pool"),
    *("services.seed_premium", "services.seed_video_note", "services.seed_wallet"),
    "services.seed_web",
}
PURE_BELOW = {"db", "config"}
# (importer, imported): why it still breaks the order. The list only shrinks.
EXCEPTIONS: dict[tuple[str, str], str] = {}

Import = tuple[str, int, str]  # the importer, the line, the imported module


def _module(name: str) -> str:
    """The module a dotted name is or lives in: `shop_bot.handlers.ui.show` is in handlers.ui."""
    names = name.split(".")[1:]
    while names:
        for module in (".".join(names), ".".join([*names, "__init__"])):
            if module in MODULES:
                return module
        names.pop()
    return "__init__"


def _called(call: ast.Call) -> str:
    return getattr(call.func, "attr", "") or getattr(call.func, "id", "")


def imports(importer: str, source: str) -> Iterator[Import]:
    """Every import of a module of the bot, each once a line."""
    for node in ast.walk(ast.parse(source)):
        if isinstance(node, ast.Import):
            names = [alias.name for alias in node.names]
        elif isinstance(node, ast.ImportFrom):
            package = ["shop_bot", *importer.split(".")][: -node.level] if node.level else []
            origin = [*package, node.module] if node.module else package
            names = [".".join([*origin, alias.name]) for alias in node.names]
        elif isinstance(node, ast.Call) and _called(node) in ("import_module", "__import__"):
            names = [str(arg.value) for arg in node.args[:1] if isinstance(arg, ast.Constant)]
        else:
            continue
        ours = [_module(name) for name in names if name.split(".")[0] == "shop_bot"]
        yield from ((importer, node.lineno, module) for module in dict.fromkeys(ours))


@cache
def _all_imports() -> tuple[Import, ...]:
    return tuple(
        found
        for module in sorted(MODULES)
        for found in imports(module, (SRC / _file(module)).read_text(encoding="utf-8"))
    )


def _file(module: str) -> str:
    return f"{module.replace('.', '/')}.py"


def part_of(module: str) -> str:
    """The part a module belongs to; empty when it is on none, which `unplaced` reports."""
    names = module.split(".")
    starts = (".".join(names[:n]) for n in range(len(names), 0, -1))
    return next((start for start in starts if start in LEVEL), "")


def allowed(importer: str, imported: str) -> bool:
    here, there = part_of(importer), part_of(imported)
    if not here or not there or here == there or LEVEL[here] == 0:
        return True
    if here in ("repos", "keyboards") and imported in PURE:
        return True
    return LEVEL[here] < LEVEL[there] or (here, there) in SIDEWAYS


def _shown(module: str) -> str:
    return module.removesuffix(".__init__")


def _said(importer: str, line: int, imported: str, advice: str) -> str:
    where = f"src/shop_bot/{_file(importer)}:{line}"
    return f"{where} импортирует shop_bot.{_shown(imported)}: {advice}"


def strays(found: Iterable[Import], exceptions: dict[tuple[str, str], str]) -> list[str]:
    wrong = [(who, line, what) for who, line, what in found if not allowed(who, what)]
    unneeded = exceptions.keys() - {(who, what) for who, _, what in wrong}
    return [
        _said(
            *(who, line, what),
            f"{_shown(part_of(who))} не зависит от {_shown(part_of(what))}, перенесите нужное в "
            "часть, которая ниже обеих, или передайте аргументом (AGENTS.md, «Parts of the bot»)",
        )
        for who, line, what in wrong
        if (who, what) not in exceptions
    ] + [
        f"{who} больше не нарушает порядок с {what}: уберите эту пару из EXCEPTIONS"
        for who, what in sorted(unneeded)
    ]


def unplaced(modules: Iterable[str]) -> list[str]:
    return [
        f"shop_bot/{part}: новой части нет на карте, поставьте её на нужный уровень в LEVELS"
        for part in sorted({m.split(".")[0] for m in modules if not part_of(m)})
    ]


def impure(found: Iterable[Import]) -> list[str]:
    """What the PURE modules, and the packages Python runs before them, import besides each other
    and PURE_BELOW."""
    names = [module.split(".") for module in PURE]
    packages = {".".join([*n[:end], "__init__"]) for n in names for end in range(1, len(n))}
    return [
        _said(who, line, what, "модуль из PURE берёт только другие из PURE, db и config")
        for who, line, what in found
        if who in PURE | packages and what not in PURE and part_of(what) not in PURE_BELOW
    ]


def test_parts_import_only_what_is_below_them() -> None:
    wrong = strays(_all_imports(), EXCEPTIONS)
    assert not wrong, "\n".join(wrong)


def test_every_part_is_on_the_map() -> None:
    assert not unplaced(MODULES), "\n".join(unplaced(MODULES))


def test_pure_modules_stay_pure() -> None:
    wrong = impure(_all_imports())
    assert not wrong, "\n".join(wrong)


UI = "shop_bot.handlers.ui"


@pytest.mark.parametrize(
    ("importer", "source", "line", "imported"),
    [
        # each way to write an import
        ("services.stars", "import shop_bot.handlers.ui", 1, UI),
        ("services.stars", "import logging, shop_bot.handlers.ui as ui", 1, UI),
        ("services.stars", "from shop_bot import handlers", 1, "shop_bot.handlers"),
        ("services.stars", "from shop_bot.handlers import ui", 1, UI),
        ("services.stars", "from shop_bot.handlers.ui import show", 1, UI),
        ("services.stars", "from shop_bot.handlers.ui import *", 1, UI),
        ("services.stars", "def f():\n    from shop_bot.handlers.ui import show", 2, UI),
        ("services.stars", "if TYPE_CHECKING:\n    from shop_bot.handlers import ui", 2, UI),
        ("services.stars", "from ..handlers import ui", 1, UI),
        ("services.stars", "importlib.import_module('shop_bot.handlers.ui')", 1, UI),
        ("services.games.policy", "from ...handlers.ui import show", 1, UI),
        ("handlers.ui", "from . import admin", 1, "shop_bot.handlers.admin"),
        ("services.__init__", "from ..handlers import ui", 1, UI),
        # each forbidden direction
        ("services.stars", "import shop_bot.main", 1, "shop_bot.main"),
        ("handlers.user.menu", "from shop_bot.handlers import admin", 1, "shop_bot.handlers.admin"),
        ("handlers.admin.menu", "import shop_bot.handlers.user", 1, "shop_bot.handlers.user"),
        (
            "handlers.user.menu",
            "from shop_bot.handlers import build_router",
            1,
            "shop_bot.handlers",
        ),
        ("handlers.ui", "from shop_bot.webapp import keys", 1, "shop_bot.webapp.keys"),
        ("handlers.__init__", "from shop_bot.webchat import bot", 1, "shop_bot.webchat.bot"),
        ("middlewares.context", "from shop_bot.handlers import ui", 1, UI),
        ("webapp.keys", "from shop_bot.handlers import ui", 1, UI),
        ("webapp.keys", "from shop_bot.webchat import bot", 1, "shop_bot.webchat.bot"),
        ("webapp.keys", "from shop_bot.webapp import server", 1, "shop_bot.webapp.server"),
        ("webchat.bot", "from shop_bot.handlers import ui", 1, UI),
        ("repos.users", "from shop_bot.handlers import ui", 1, UI),
        ("repos.users", "from shop_bot import services", 1, "shop_bot.services"),
        ("repos.users", "from shop_bot.services import stars", 1, "shop_bot.services.stars"),
        ("repos.users", "import shop_bot.payments.errors", 1, "shop_bot.payments.errors"),
        ("keyboards.builder", "import shop_bot.services.stars", 1, "shop_bot.services.stars"),
        ("payments.errors", "import shop_bot.services.errors", 1, "shop_bot.services.errors"),
        ("payments.errors", "import shop_bot.keyboards.builder", 1, "shop_bot.keyboards.builder"),
        ("config", "import shop_bot.repos.users", 1, "shop_bot.repos.users"),
        ("config", "import shop_bot.services.errors", 1, "shop_bot.services.errors"),
        ("anon", "from shop_bot import analytics", 1, "shop_bot.analytics"),
    ],
)
def test_an_import_from_above_is_seen(importer: str, source: str, line: int, imported: str) -> None:
    [message] = strays(imports(importer, source), {})
    assert message.startswith(f"src/shop_bot/{_file(importer)}:{line} импортирует {imported}: ")


@pytest.mark.parametrize(
    ("importer", "source"),
    [
        ("main", "from shop_bot.handlers.admin import menu\nimport shop_bot.webapp.server"),
        ("__main__", "from shop_bot.main import main"),
        ("webapp.server", "from shop_bot.webchat import bot"),
        ("handlers.__init__", "from shop_bot.handlers import admin, ui, user"),
        ("handlers.admin.menu", "from shop_bot.handlers.ui import show\nfrom . import common"),
        ("handlers.user.menu", "from shop_bot.handlers.context import Ctx"),
        ("webchat.auth", "from shop_bot.webapp import keys"),
        ("services.stars", "from shop_bot.payments import errors\nfrom . import render"),
        ("payments.errors", "import shop_bot.repos.users, shop_bot.analytics"),
        ("repos.users", "from shop_bot.services.identity import person"),
        ("keyboards.builder", "from shop_bot.services import render"),
        ("sentry", "from shop_bot import anon, config, redact"),
        ("config", "import shop_bot\nimport shop_bot_tools.handlers\nfrom pathlib import Path"),
    ],
)
def test_the_way_down_is_open(importer: str, source: str) -> None:
    assert not strays(imports(importer, source), {})


def test_an_exception_holds_while_it_is_needed() -> None:
    pair = {("services.stars", "handlers.ui"): "a reason"}
    assert not strays(imports("services.stars", f"import {UI}"), pair)
    [message] = strays(imports("services.stars", "import logging"), pair)
    assert "уберите эту пару из EXCEPTIONS" in message


def test_a_new_part_is_asked_to_be_placed() -> None:
    [message] = unplaced(["services.stars", "crm.__init__", "crm.leads"])
    assert message.startswith("shop_bot/crm: новой части нет на карте")


@pytest.mark.parametrize(
    ("module", "source", "seen"),
    [
        ("services.render", "import shop_bot.services.stars", True),
        ("services.funnel", "import shop_bot.repos.users", True),
        ("services.games.__init__", "import shop_bot.services.stars", True),
        ("services.render", "import shop_bot.services.rich, shop_bot.db.models.shop", False),
        ("services.stars", "import shop_bot.repos.users", False),
    ],
)
def test_a_pure_module_is_held_pure(module: str, source: str, seen: bool) -> None:
    assert bool(impure(imports(module, source))) is seen
