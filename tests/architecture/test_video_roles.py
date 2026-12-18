"""A video's role decides which pool may read it, so the role lives in one module.

Only `repos/video_roles.py` and the model name the role columns. A file in repos/ or services/ that
works with `VideoLink` either goes through the roles module or is on the reviewed list below of
files that never choose which videos a pool sells."""

import ast
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
SRC = ROOT / "src" / "shop_bot"
COLUMNS = {"channel_role", "starter_only"}
OWNERS = {"repos/video_roles.py", "db/models/videos.py"}

# Read-only views of one video or of what a buyer already has, address and file bookkeeping, and
# Discord rows (always ordinary): none of them picks videos for a pool. `premium_publish` only checks
# that the one video of an offer the owner opens has a file and is not archived.
# `repos/deck.py` reads only the links of one order already given to the player.
# `services/games/award.py` and `services/games/chests.py` only pass on the newbie's gift videos that
# `services/video_starter.py` (reviewed above) picked from the starter pool, and the cards of one order.
# `repos/video_peek.py` and `services/peek_queue.py` make the blurred piece of every active video,
# whatever its pool, and give no video to anybody. `services/games/peek.py` and
# `services/games/chest_rest.py` only read the pieces of, and move, the videos of one order already
# given to the player.
ROLE_AGNOSTIC = {
    "repos/deck.py",
    "repos/order_card.py",
    "repos/video_aliases.py",
    "repos/video_archive.py",
    "repos/video_discord.py",
    "repos/video_peek.py",
    "repos/video_removal.py",
    "repos/video_source_index.py",
    "services/games/award.py",
    "services/games/chest_rest.py",
    "services/games/chests.py",
    "services/games/peek.py",
    "services/peek_queue.py",
    "services/premium_publish.py",
    "services/video_media.py",
    "services/video_peek.py",
    "services/video_starter.py",
    "services/video_starter_scan.py",
}


def _rel(path: Path) -> str:
    return path.relative_to(SRC).as_posix()


def _names(tree: ast.Module) -> set[str]:
    found: set[str] = set()
    for node in ast.walk(tree):
        if isinstance(node, ast.Attribute):
            found.add(node.attr)
        elif isinstance(node, ast.Name):
            found.add(node.id)
        elif isinstance(node, ast.keyword | ast.arg) and node.arg:
            found.add(node.arg)
        elif isinstance(node, ast.Constant) and isinstance(node.value, str):
            found.add(node.value)
    return found


def _imports(tree: ast.Module, name: str, *, module: bool) -> bool:
    for node in ast.walk(tree):
        if isinstance(node, ast.ImportFrom):
            if module and node.module and node.module.endswith(name):
                return True
            if not module and any(alias.name == name for alias in node.names):
                return True
    return False


FILES = sorted(SRC.rglob("*.py"))
POOL_FILES = [
    path
    for path in FILES
    if _rel(path).startswith(("repos/", "services/")) and _rel(path) not in OWNERS
]


@pytest.mark.parametrize("path", [p for p in FILES if _rel(p) not in OWNERS], ids=_rel)
def test_role_columns_are_named_only_by_the_roles_module_and_the_model(path: Path) -> None:
    used = COLUMNS & _names(ast.parse(path.read_text(encoding="utf-8")))
    assert not used, f"{_rel(path)} uses {sorted(used)}: use repos/video_roles.py"


@pytest.mark.parametrize("path", POOL_FILES, ids=_rel)
def test_files_using_video_links_go_through_the_roles_module(path: Path) -> None:
    tree = ast.parse(path.read_text(encoding="utf-8"))
    if not _imports(tree, "VideoLink", module=False):
        return
    ok = _imports(tree, "repos.video_roles", module=True) or _rel(path) in ROLE_AGNOSTIC
    assert ok, f"{_rel(path)} reads VideoLink: import repos.video_roles or review it as agnostic"


def test_reviewed_list_has_no_stale_entries() -> None:
    for name in ROLE_AGNOSTIC:
        tree = ast.parse((SRC / name).read_text(encoding="utf-8"))
        assert _imports(tree, "VideoLink", module=False), f"{name} no longer reads VideoLink"
