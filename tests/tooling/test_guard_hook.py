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


class Checks:
    """What `gh pr checks --json bucket` prints for checks in these buckets."""

    def __init__(self, *buckets: str) -> None:
        self.stdout = json.dumps([{"bucket": bucket} for bucket in buckets])


@pytest.mark.parametrize(
    ("buckets", "merges"),
    [
        (["pass", "skipping"], True),
        (["pass", "pending"], False),
        (["pass", "fail"], False),
        (["pass", "cancel", "skipping"], False),  # stopped by its time limit: gh itself exits 0
        ([], False),
    ],
)
def test_merge_waits_for_green_checks(
    buckets: list[str], merges: bool, monkeypatch: pytest.MonkeyPatch, on_branch
) -> None:
    on_branch("feature/x")
    monkeypatch.setattr(guard.subprocess, "run", lambda *a, **k: Checks(*buckets))
    assert (guard.blocked("gh pr merge 7 --squash") is None) == merges


def test_merge_without_an_answer_about_the_checks_is_blocked(
    monkeypatch: pytest.MonkeyPatch, on_branch
) -> None:
    on_branch("feature/x")
    silent = Checks()
    silent.stdout = ""  # gh failed: no such pull request, no network, or «$n» instead of a number
    monkeypatch.setattr(guard.subprocess, "run", lambda *a, **k: silent)
    assert guard.blocked("gh pr merge $n --merge")


@pytest.mark.parametrize(
    "command",
    [
        "if gh pr checks 7; then gh pr merge 7 --admin; fi",
        "for n in 7 8; do gh pr merge 7 --admin; done",
        "(gh pr merge 7 --admin)",
        "true || { git push origin main; }",
        "if ! git push origin main; then echo no; fi",
        "timeout 40 gh pr merge 7 --admin",
        "timeout -k 5 40s git push origin main",
        "rtk gh pr merge 7 --admin",
        "if true; then timeout 40 rtk gh pr merge 7 --admin; fi",
    ],
)
def test_a_command_behind_other_words_is_seen(command: str, on_branch) -> None:
    on_branch("feature/x")
    assert guard.blocked(command)


@pytest.mark.parametrize(("branch", "blocked"), [("main", True), ("fix/x", False)])
def test_branch_is_read_where_the_command_runs(
    branch: str, blocked: bool, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The hook starts in the main checkout (on main); a worktree on a branch is not on main.

    The event is UTF-8, but Python on a Russian Windows reads stdin as cp1251: a folder named in
    Russian became one that does not exist, and the crashed hook let the command through."""
    repo = tmp_path / "Боты"
    git_dir = repo / ".git"  # the least git accepts as a repository
    (git_dir / "objects").mkdir(parents=True)
    (git_dir / "refs").mkdir()
    (git_dir / "HEAD").write_text(f"ref: refs/heads/{branch}\n")
    event = {"cwd": str(repo), "tool_input": {"command": "git commit -m x"}}
    sent = io.BytesIO(json.dumps(event, ensure_ascii=False).encode())
    monkeypatch.setattr(sys, "stdin", io.TextIOWrapper(sent, encoding="cp1251"))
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
    monkeypatch.setattr(
        guard.subprocess, "run", lambda cmd, **k: asked.append(cmd) or Checks("pass")
    )
    assert guard.blocked("gh pr merge 27 --repo me/shopbot --squash") is None
    assert asked == [["gh", "pr", "checks", "27", "--repo", "me/shopbot", "--json", "bucket"]]
