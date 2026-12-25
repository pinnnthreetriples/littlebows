"""scripts/game_source.sh: the hash of what the game is built from, the same for the build, CI and the deploy."""

import asyncio
import shutil
from pathlib import Path

import pytest

ROOT = Path(__file__).parents[2]
GAME = "prototypes/minigames-next"
BASH = shutil.which("bash")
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


async def _source(folder: Path, commit: str = "HEAD") -> str:
    assert BASH is not None
    return await _run(folder, BASH, (ROOT / "scripts" / "game_source.sh").as_posix(), commit)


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
