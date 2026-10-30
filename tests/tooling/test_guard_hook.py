"""The Claude Code hook that keeps agents off main and off the server (AGENTS.md)."""

import importlib.util
from pathlib import Path

import pytest

_SPEC = importlib.util.spec_from_file_location(
    "guard", Path(__file__).parents[2] / ".claude" / "hooks" / "guard.py"
)
assert _SPEC and _SPEC.loader
guard = importlib.util.module_from_spec(_SPEC)
_SPEC.loader.exec_module(guard)

SSH = "ssh -i ~/.ssh/id_ed25519 root@144.31.102.56"


@pytest.fixture
def on_branch(monkeypatch: pytest.MonkeyPatch):
    def use(name: str) -> None:
        monkeypatch.setattr(guard, "git", lambda *args: name)

    return use


@pytest.mark.parametrize(
    "command",
    [
        "git push origin main",
        "git push origin HEAD:main",
        "git push -f origin +main",
        "git push origin feature/x:refs/heads/main",
        "scp app.py root@144.31.102.56:/opt/shopbot/app/",
        "rsync -a src/ root@144.31.102.56:/opt/shopbot/app/src/",
        f"{SSH} 'cd /opt/shopbot/app && tar xzf -'",
        f"{SSH} 'systemctl restart shopbot'",
        f"{SSH} \"sed -i 's/a/b/' /opt/shopbot/app/.env\"",
        f"{SSH} 'echo x > /opt/shopbot/app/src/a.py'",
        f"{SSH} 'cd /opt/shopbot/app && uv sync'",
        "gh pr merge 7 --admin",
    ],
)
def test_blocks(command: str, on_branch) -> None:
    on_branch("feature/x")
    assert guard.blocked(command)


@pytest.mark.parametrize(
    "command",
    [
        "git push -u origin feature/x",
        "git commit -m 'Fix the stars button'",
        "git log --grep commit",
        f"{SSH} 'journalctl -u shopbot -n 50 --no-pager'",
        f"{SSH} 'cat /opt/shopbot/app/DEPLOYED; ls /opt/shopbot/backups'",
        f"{SSH} 'systemctl status shopbot 2>&1 | head'",
        f"{SSH} 'grep -c Traceback /var/log/syslog > /dev/null'",
        "bash scripts/deploy.sh",
        "docker run --rm image",
    ],
)
def test_allows(command: str, on_branch) -> None:
    on_branch("feature/x")
    assert guard.blocked(command) is None


def test_commit_and_bare_push_on_main_are_blocked(on_branch) -> None:
    on_branch("main")
    assert guard.blocked("git commit -m 'x'")
    assert guard.blocked("git -c user.name=a commit -m 'x'")
    assert guard.blocked("git push")
    assert guard.blocked("git status && git push origin")


def test_merge_waits_for_green_checks(monkeypatch: pytest.MonkeyPatch, on_branch) -> None:
    on_branch("feature/x")
    codes = iter([8, 0])

    class Done:
        def __init__(self) -> None:
            self.returncode = next(codes)

    monkeypatch.setattr(guard.subprocess, "run", lambda *a, **k: Done())
    assert guard.blocked("gh pr merge 7 --squash")
    assert guard.blocked("gh pr merge 7 --squash") is None
