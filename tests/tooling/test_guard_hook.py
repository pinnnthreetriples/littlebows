"""The Claude Code hook that keeps agents off main and off the server (AGENTS.md)."""

import importlib.util
import io
import json
import sys
from pathlib import Path

import pytest

_SPEC = importlib.util.spec_from_file_location(
    "guard", Path(__file__).parents[2] / ".claude" / "hooks" / "guard.py"
)
assert _SPEC and _SPEC.loader
guard = importlib.util.module_from_spec(_SPEC)
_SPEC.loader.exec_module(guard)

SSH = "ssh -i ~/.ssh/id_ed25519 root@203.0.113.7"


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
        "scp app.py root@203.0.113.7:/opt/shopbot/app/",
        "rsync -a src/ root@203.0.113.7:/opt/shopbot/app/src/",
        "ssh -l root 203.0.113.7 'rm /opt/shopbot/app/.env'",
        "ssh root@vps.example 'rm /opt/shopbot/app/.env'",
        "ssh $(git config littlebows.host) 'systemctl restart littlebows'",
        'scp app.py "$SHOPBOT_HOST:/opt/littlebows/app/"',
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
        "ssh $(git config littlebows.host) 'journalctl -u littlebows -n 50 --no-pager'",
        "cp a.txt b.txt && curl http://127.0.0.1:8081/",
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


@pytest.mark.parametrize(("branch", "blocked"), [("main", True), ("fix/x", False)])
def test_branch_is_read_where_the_command_runs(
    branch: str, blocked: bool, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The hook starts in the main checkout (on main); a worktree on a branch is not on main."""
    git_dir = tmp_path / ".git"  # the least git accepts as a repository
    (git_dir / "objects").mkdir(parents=True)
    (git_dir / "refs").mkdir()
    (git_dir / "HEAD").write_text(f"ref: refs/heads/{branch}\n")
    event = {"cwd": str(tmp_path), "tool_input": {"command": "git commit -m x"}}
    monkeypatch.setattr(sys, "stdin", io.StringIO(json.dumps(event)))
    monkeypatch.setattr(guard, "RUN_IN", [None])
    if blocked:
        with pytest.raises(SystemExit):
            guard.main()
    else:
        guard.main()


@pytest.mark.parametrize(
    ("command", "target"),
    [
        ("gh pr merge 7 --squash", ["7"]),
        ("gh pr merge --squash", []),
        ("gh pr merge 27 --repo me/shopbot --squash", ["27", "--repo", "me/shopbot"]),
        ("gh pr merge --repo me/shopbot 27", ["27", "--repo", "me/shopbot"]),
        ("gh pr merge -R me/shopbot 27", ["27", "--repo", "me/shopbot"]),
        ("gh pr merge 27 --repo=me/shopbot", ["27", "--repo", "me/shopbot"]),
    ],
)
def test_merge_checks_the_pull_request_it_merges(command: str, target: list[str]) -> None:
    assert guard.merge_target(command.split()) == target


def test_merge_in_another_repository_checks_that_repository(
    monkeypatch: pytest.MonkeyPatch, on_branch
) -> None:
    on_branch("feature/x")
    asked: list[list[str]] = []

    class Done:
        returncode = 0

    monkeypatch.setattr(guard.subprocess, "run", lambda cmd, **k: asked.append(cmd) or Done())
    assert guard.blocked("gh pr merge 27 --repo me/shopbot --squash") is None
    assert asked == [["gh", "pr", "checks", "27", "--repo", "me/shopbot"]]
