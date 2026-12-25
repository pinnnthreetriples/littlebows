"""scripts/game_source.sh: the hash of what the game is built from, the same for the build, CI and the deploy.
scripts/game_pictures.sh: the hash of what its pictures are made of; CI takes an earlier run's pictures only by it."""

import asyncio
import re
import shutil
from pathlib import Path

import pytest

ROOT = Path(__file__).parents[2]
GAME = "prototypes/minigames-next"
BASH = shutil.which("bash")
COMMENT = re.compile(r"/\*.*?\*/|(?:^|(?<=\s))//[^\n]*", re.DOTALL)
QUOTED = re.compile(r"""["'`]([^"'`\s]+)["'`]""")
pytestmark = pytest.mark.skipif(BASH is None, reason="needs bash")


async def _run(folder: Path, *command: str) -> str:
    process = await asyncio.create_subprocess_exec(
        *command, cwd=folder, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.STDOUT
    )
    out, _ = await asyncio.wait_for(process.communicate(), 30)
    assert process.returncode == 0, out.decode()
    return out.decode().strip()


async def _git(repo: Path, *args: str) -> str:
    who = ("-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false")
    return await _run(repo, "git", *who, *args)


async def _source(folder: Path, commit: str = "HEAD", script: str = "game_source.sh") -> str:
    assert BASH is not None
    return await _run(folder, BASH, (ROOT / "scripts" / script).as_posix(), commit)


async def _commit(repo: Path) -> None:
    await _git(repo, "add", "-A")
    await _git(repo, "commit", "-qm", "x")


@pytest.fixture
async def repo(tmp_path: Path) -> Path:
    for name in (
        "src/main.ts",
        "art/hat.png",
        "tools/build-assets.mjs",
        "tests/a.ts",
        "package-lock.json",
        "../../.github/workflows/ci.yml",
    ):
        path = tmp_path / GAME / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text("one")
    await _git(tmp_path, "init", "-q")
    await _commit(tmp_path)
    return tmp_path


@pytest.mark.parametrize("name", ["src/main.ts", "src/new.ts", "art/hat.png", "package-lock.json"])
async def test_what_the_build_is_made_of_changes_it(repo: Path, name: str) -> None:
    before = await _source(repo)
    (repo / GAME / name).write_text("two")
    assert await _source(repo) == before, "not before the commit: the deploy sends commits"
    await _commit(repo)
    assert await _source(repo) != before
    assert await _source(repo, "HEAD^") == before


async def test_the_tests_and_the_bot_do_not(repo: Path) -> None:
    before = await _source(repo)
    (repo / GAME / "tests/a.ts").write_text("two")
    (repo / "bot.py").write_text("two")
    await _commit(repo)
    assert await _source(repo) == before
    assert await _source(repo / GAME) == before, "from any folder"


@pytest.mark.parametrize(
    "name", ["art/hat.png", "art/new.png", "tools/build-assets.mjs", "package-lock.json"]
)
async def test_the_pictures_are_made_anew_when_what_they_are_made_of_changes(
    repo: Path, name: str
) -> None:
    before = await _source(repo, script="game_pictures.sh")
    (repo / GAME / "src/main.ts").write_text("two")
    await _commit(repo)
    assert await _source(repo, script="game_pictures.sh") == before, (
        "the rest of the game does not matter"
    )
    (repo / GAME / name).write_text("two")
    await _commit(repo)
    assert await _source(repo, script="game_pictures.sh") != before


def _listed() -> list[str]:
    """What scripts/game_pictures.sh gives to `git ls-tree`."""
    command = (ROOT / "scripts" / "game_pictures.sh").read_text(encoding="utf-8")
    found = re.search(r"git ls-tree .*? -- (.+?)\n}", command.replace("\\\n", " "))
    assert found
    return found[1].split()


def _named_in(name: str, tracked: set[str]) -> set[str]:
    """The files and folders of the game that the code names, from its own folder or from the game's."""
    path = ROOT / GAME / name
    found = set()
    for quoted in QUOTED.findall(COMMENT.sub("", path.read_text(encoding="utf-8"))):
        for start in (path.parent, ROOT / GAME):
            there = (start / quoted).resolve()
            if there.is_relative_to(ROOT / GAME):
                found.add(there.relative_to(ROOT / GAME).as_posix())
    return found & tracked


async def test_all_the_pictures_are_made_of_is_listed() -> None:
    files = (await _git(ROOT / GAME, "ls-files")).splitlines()
    folders = {folder.as_posix() for file in files for folder in Path(file).parents}
    tracked = {*files, *folders} - {"."}
    listed = _listed()
    assert {"art", "package-lock.json", ".nvmrc"} <= set(listed) <= tracked
    seen, left = set[str](), {"tools/build-assets.mjs"}
    while left:
        name = left.pop()
        seen.add(name)
        assert any(Path(name).is_relative_to(known) for known in listed), (
            f"the pictures are made with {name}: scripts/game_pictures.sh has to know it"
        )
        if name.endswith((".ts", ".mjs", ".js")):
            left |= _named_in(name, tracked) - seen
    assert {"art", "tools/glob-sorted.mjs"} <= seen, "the walk sees a folder and what a hook brings"
