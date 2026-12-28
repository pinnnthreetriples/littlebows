"""scripts/deploy.sh run from end to end on a copy of it: its paths, port and 90 seconds are the
test's, `ssh` runs the remote part right here, and git, gh, rsync and systemd are stubs."""

import asyncio
import os
import shutil
import sys
import tarfile
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path

import pytest
from aiohttp import web
from aiohttp.test_utils import TestServer

SCRIPTS = Path(__file__).parents[2] / "scripts"
BASH = shutil.which("bash")
PYTHON = "3.15.3"  # the one deploy.sh puts on the server
pytestmark = pytest.mark.skipif(BASH is None, reason="needs bash and curl")

UP = {"db": True, "bot": True, "stars": True, "jobs": True, "videos": True}
STUBS = {
    # the last arguments are the command: ssh joins them and gives them to the login shell
    "ssh": 'while [ "$1" != stub-host ]; do shift; done; shift; exec bash -c "$*"',
    "gh": "echo success",
    "git": 'case "$*" in *archive*) cat "$STUB_ROOT/new.tar";; *rev-parse*) echo newsha;; '
    '*next.source*) cat "$STUB_ROOT/next.source";; esac',
    "chown": "",
    # the bot's user only ever runs uv: the calls are written down, a test may make them fail
    "runuser": 'echo "$*" >> "$STUB_ROOT/uv.log"; [ ! -e "$STUB_ROOT/uv.fails" ]',
    "systemctl": 'echo "$*" >> "$STUB_ROOT/systemctl.log"',
    "journalctl": "",
    "sleep": "exec python-of-the-test -c 'import time; time.sleep(0.05)'",
    # what the server keeps to itself is excluded, as by the script's own --exclude
    "rsync": """src="${@: -2:1}" dst="${@: -1}"
for item in "$src"*; do
  case "$(basename "$item")" in data|DEPLOYED) ;; *) cp -r "$item" "$dst";; esac
done""",
}
NO_FLOCK = shutil.which("flock") is None  # Git for Windows has none; CI and the server do


@dataclass
class Server:
    root: Path

    @property
    def live(self) -> str:
        return (self.root / "app" / "DEPLOYED").read_text().strip()

    @property
    def code(self) -> str:
        return (self.root / "app" / "VERSION").read_text().strip()

    def synced(self) -> list[tuple[str, str]]:
        """Every `uv sync`: the environment and the Python version it was for."""
        log = self.root / "uv.log"
        lines = log.read_text().splitlines() if log.exists() else []
        calls = [line.split() for line in lines if " sync " in line]
        return [
            (
                next(w for w in words if w.startswith("UV_PROJECT_ENVIRONMENT=")).split("/")[-1],
                words[words.index("--python") + 1],
            )
            for words in calls
        ]

    def python(self, version: str) -> None:
        """The version the server's environment says it has; other calls go to the test's Python."""
        _stub(
            self.root / "app" / ".venv" / "bin" / "python",
            f'case "$*" in *version_info*) echo {version};; *) exec python-of-the-test "$@";; esac',
        )

    def restarts(self) -> int:
        log = self.root / "systemctl.log"
        return log.read_text().count("restart") if log.exists() else 0


def _stub(path: Path, body: str) -> None:
    python = Path(sys.executable).as_posix()
    text = f"#!/usr/bin/env bash\n{body.replace('python-of-the-test', f'"{python}"')}\n"
    path.write_text(text, encoding="utf-8", newline="\n")
    path.chmod(0o755)


@pytest.fixture
def server(tmp_path: Path) -> Server:
    """A server with the old code live, and the new one ready to be sent to it."""
    root = tmp_path / "littlebows"
    for folder in ("app/data", "app/.venv/bin", "backups", "releases"):
        (root / folder).mkdir(parents=True)
    (root / "app" / "VERSION").write_text("old")
    (root / "app" / "DEPLOYED").write_text("oldsha\n")
    new = tmp_path / "new"
    (new / "scripts").mkdir(parents=True)
    (new / "VERSION").write_text("new")
    shutil.copy(SCRIPTS / "db_rollback.py", new / "scripts")
    with tarfile.open(root / "new.tar", "w") as tar:
        tar.add(new, arcname=".")
    stubs = tmp_path / "bin"
    stubs.mkdir()
    for name, body in STUBS.items():
        _stub(stubs / name, body)
    if NO_FLOCK:
        _stub(stubs / "flock", "")
    _stub(tmp_path / "deploy_bot_api.sh", "")
    _stub(tmp_path / "game_source.sh", '[ "$1" = newsha ] && echo sources')
    (root / "next.source").write_text("sources\n")
    server = Server(root)
    server.python(PYTHON)
    return server


def site(server: Server, parts: Callable[[str], dict[str, bool]]) -> web.Application:
    """The bot's web server; `parts`: what /healthz says for the code that is live."""

    async def page(_: web.Request) -> web.Response:
        return web.Response(text="the game")

    async def healthz(_: web.Request) -> web.Response:
        said = parts(server.code)
        ok = all(said.values())
        return web.json_response({"ok": ok, **said}, status=200 if ok else 503)

    app = web.Application()
    app.router.add_get("/", page)
    app.router.add_get("/healthz", healthz)
    return app


async def deploy(server: Server, parts: Callable[[str], dict[str, bool]]) -> tuple[int, str]:
    assert BASH is not None
    folder = server.root.parent
    async with TestServer(site(server, parts)) as web_server:
        text = (SCRIPTS / "deploy.sh").read_text(encoding="utf-8")
        for real, ours in (
            ("/opt/littlebows", server.root.as_posix()),
            ("127.0.0.1:8081", f"127.0.0.1:{web_server.port}"),
            ("SECONDS + 90", "SECONDS + 3"),
        ):
            assert real in text
            text = text.replace(real, ours)
        script = folder / "deploy.sh"
        script.write_text(text, encoding="utf-8", newline="\n")
        env = {
            **os.environ,
            "PATH": f"{folder / 'bin'}{os.pathsep}{os.environ['PATH']}",
            "SHOPBOT_HOST": "stub-host",
            "STUB_ROOT": server.root.as_posix(),
        }
        process = await asyncio.create_subprocess_exec(
            BASH,
            str(script),
            env=env,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.STDOUT,
        )
        out, _ = await asyncio.wait_for(process.communicate(), 60)
    return process.returncode or 0, out.decode()


async def test_a_healthy_bot_is_live(server: Server) -> None:
    code, out = await deploy(server, lambda _: UP)
    assert code == 0, out
    assert "Live: newsha" in out and "Stars" not in out
    assert (server.live, server.code, server.restarts()) == ("newsha", "new", 1)


async def test_a_game_newer_than_its_build_is_not_deployed(server: Server) -> None:
    (server.root / "next.source").write_text("older sources\n")
    code, out = await deploy(server, lambda _: UP)
    assert code == 1
    assert "scripts/build_game.sh" in out
    assert (server.live, server.code, server.restarts()) == ("oldsha", "old", 0)


async def test_a_bot_that_takes_its_time_is_waited_for(server: Server) -> None:
    asked: list[str] = []

    def later(code: str) -> dict[str, bool]:
        asked.append(code)
        return UP if len(asked) > 3 else {**UP, "bot": False}

    code, out = await deploy(server, later)
    assert code == 0, out
    assert server.live == "newsha" and len(asked) > 3


@pytest.mark.parametrize("part", ["db", "bot", "jobs", "videos"])
async def test_a_bot_that_never_gets_healthy_is_rolled_back(server: Server, part: str) -> None:
    def parts(code: str) -> dict[str, bool]:
        # the old code may be older than the parts «jobs» and «videos»
        return {**UP, part: False} if code == "new" else {"db": True, "bot": True, "stars": True}

    code, out = await deploy(server, parts)
    assert code == 1
    assert "did not come up on newsha" in out and part in out
    assert (server.live, server.code, server.restarts()) == ("oldsha", "old", 2)
    assert out.count("/healthz:") == 1, out  # the old code came up


async def test_a_silent_stars_bot_is_a_warning(server: Server) -> None:
    code, out = await deploy(server, lambda _: {**UP, "stars": False})
    assert code == 0, out
    assert "Stars" in out and "Live: newsha" in out
    assert (server.live, server.restarts()) == ("newsha", 1)


async def test_the_same_python_is_not_tried_again(server: Server) -> None:
    code, out = await deploy(server, lambda _: UP)
    assert code == 0, out
    assert server.synced() == [(".venv", PYTHON)]
    assert "python install" not in (server.root / "uv.log").read_text()


@pytest.mark.parametrize("was", ["3.13.17", "3.15.1"])
async def test_a_new_python_is_tried_beside_the_bot_first(server: Server, was: str) -> None:
    server.python(was)
    code, out = await deploy(server, lambda _: UP)
    assert code == 0, out
    assert f"{was} -> {PYTHON}" in out
    first = (server.root / "uv.log").read_text().splitlines()[0]
    assert first.endswith(f"python install -q --no-bin {PYTHON}")
    assert server.synced() == [("venv-trial", PYTHON), (".venv", PYTHON)]


async def test_a_python_that_does_not_install_leaves_the_bot_alone(server: Server) -> None:
    server.python("3.15.1")
    (server.root / "uv.fails").touch()
    code, out = await deploy(server, lambda _: UP)
    assert code == 1
    assert "did not touch the bot" in out
    assert (server.live, server.code, server.restarts()) == ("oldsha", "old", 0)


async def test_a_rollback_brings_the_old_python_back(server: Server) -> None:
    server.python("3.15.1")
    code, _ = await deploy(server, lambda version: {**UP, "bot": version == "old"})
    assert code == 1
    assert server.synced() == [("venv-trial", PYTHON), (".venv", PYTHON), (".venv", "3.15.1")]
    assert (server.live, server.code, server.restarts()) == ("oldsha", "old", 2)


@pytest.mark.skipif(NO_FLOCK, reason="needs flock")
async def test_a_second_deploy_stops_at_once_and_touches_nothing(server: Server) -> None:
    lock = server.root / "deploy.lock"
    holder = await asyncio.create_subprocess_exec(
        "flock", str(lock), "-c", "echo held; read -r _", stdin=-1, stdout=-1
    )
    assert holder.stdin and holder.stdout
    try:
        assert await holder.stdout.readline() == b"held\n"
        code, out = await deploy(server, lambda _: UP)
        assert code != 0
        assert "Another deploy is running" in out
        assert (server.live, server.code, server.restarts()) == ("oldsha", "old", 0)
        assert not list((server.root / "releases").iterdir())  # the running one may need it
    finally:
        holder.stdin.close()
        await holder.wait()
    code, out = await deploy(server, lambda _: UP)
    assert code == 0, out


@pytest.mark.skipif(NO_FLOCK, reason="needs flock")
async def test_the_lock_is_free_after_a_failed_deploy(server: Server) -> None:
    code, _ = await deploy(server, lambda version: {**UP, "bot": version == "old"})
    assert code == 1
    code, out = await deploy(server, lambda _: UP)
    assert code == 0, out
