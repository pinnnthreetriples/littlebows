import ast
import re
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
SRC = ROOT / "src" / "shop_bot"
PY_FILES = sorted(SRC.rglob("*.py"))
TEST_FILES = sorted((ROOT / "tests").rglob("*.py"))
MAX_FILE_LINES = 300
MAX_FUNCTION_LINES = 50
SECRET = re.compile(r"\d{8,10}:[A-Za-z0-9_-]{35}|(api[_-]?key|secret)\s*=\s*['\"][^'\"]{12,}")


def _rel(path: Path) -> str:
    return path.relative_to(ROOT).as_posix()


def _tree(path: Path) -> ast.Module:
    return ast.parse(path.read_text(encoding="utf-8"))


@pytest.mark.parametrize("path", PY_FILES + TEST_FILES, ids=_rel)
def test_file_is_short(path: Path) -> None:
    lines = len(path.read_text(encoding="utf-8").splitlines())
    assert lines <= MAX_FILE_LINES, f"{_rel(path)}: {lines} строк, лимит {MAX_FILE_LINES}"


@pytest.mark.parametrize("path", PY_FILES, ids=_rel)
def test_functions_are_short(path: Path) -> None:
    for node in ast.walk(_tree(path)):
        if isinstance(node, ast.FunctionDef | ast.AsyncFunctionDef):
            size = (node.end_lineno or node.lineno) - node.lineno + 1
            assert size <= MAX_FUNCTION_LINES, f"{_rel(path)}:{node.name} — {size} строк"


@pytest.mark.parametrize("path", PY_FILES, ids=_rel)
def test_no_print_and_no_bare_except(path: Path) -> None:
    for node in ast.walk(_tree(path)):
        if isinstance(node, ast.Call) and getattr(node.func, "id", None) == "print":
            pytest.fail(f"{_rel(path)}:{node.lineno} print() — используйте logging")
        if isinstance(node, ast.ExceptHandler) and node.type is None:
            pytest.fail(f"{_rel(path)}:{node.lineno} голый except:")


@pytest.mark.parametrize("path", PY_FILES + TEST_FILES, ids=_rel)
def test_no_todo_markers(path: Path) -> None:
    text = path.read_text(encoding="utf-8")
    marker = re.search(r"#\s*(TODO|FIXME|XXX|HACK)\b", text)
    assert marker is None, f"{_rel(path)}: незакрытая пометка {marker.group(1) if marker else ''}"


@pytest.mark.parametrize("path", PY_FILES, ids=_rel)
def test_no_hardcoded_secrets(path: Path) -> None:
    assert not SECRET.search(path.read_text(encoding="utf-8")), f"{_rel(path)}: похоже на секрет"


@pytest.mark.parametrize("path", sorted((SRC / "handlers").rglob("*.py")), ids=_rel)
def test_handlers_do_not_touch_sql(path: Path) -> None:
    for node in ast.walk(_tree(path)):
        if isinstance(node, ast.Import | ast.ImportFrom):
            names = (
                [node.module or ""]
                if isinstance(node, ast.ImportFrom)
                else [alias.name for alias in node.names]
            )
            assert not any(n.startswith("sqlalchemy") for n in names), (
                f"{_rel(path)}: обработчики работают с базой только через repos/ и services/"
            )


def test_services_do_not_import_handlers() -> None:
    for path in sorted((SRC / "services").rglob("*.py")) + sorted((SRC / "repos").rglob("*.py")):
        text = path.read_text(encoding="utf-8")
        assert "shop_bot.handlers" not in text, f"{_rel(path)} зависит от обработчиков"
