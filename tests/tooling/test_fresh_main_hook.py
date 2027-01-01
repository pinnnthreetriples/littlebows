"""The Claude Code SessionStart hook that warns when a checkout/worktree starts behind origin/main."""

import importlib.util
import io
import json
import subprocess
import sys
from pathlib import Path

import pytest

_SPEC = importlib.util.spec_from_file_location(
    "fresh_main", Path(__file__).parents[2] / ".claude" / "hooks" / "fresh_main.py"
)
assert _SPEC and _SPEC.loader
fresh_main = importlib.util.module_from_spec(_SPEC)
_SPEC.loader.exec_module(fresh_main)


def _ok(stdout: str = "") -> subprocess.CompletedProcess[str]:
    return subprocess.CompletedProcess(["git"], 0, stdout=stdout, stderr="")


def _fail() -> subprocess.CompletedProcess[str]:
    return subprocess.CompletedProcess(["git"], 1, stdout="", stderr="err")


@pytest.fixture
def run(monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]):
    def hook(
        responses: dict[tuple[str, ...], subprocess.CompletedProcess[str]], cwd: str = "."
    ) -> str:
        calls: list[tuple[str, ...]] = []

        def fake_git(
            call_cwd: str | None, *args: str, timeout: int = 10
        ) -> subprocess.CompletedProcess[str]:
            calls.append(args)
            return responses.get(args, _fail())

        monkeypatch.setattr(fresh_main, "_git", fake_git)
        raw = json.dumps({"cwd": cwd}).encode("utf-8")
        monkeypatch.setattr(sys, "stdin", io.TextIOWrapper(io.BytesIO(raw)))
        fresh_main.main()
        return capsys.readouterr().out

    return hook


def test_warns_when_feature_branch_is_behind_origin_main(run) -> None:
    out = run(
        {
            ("branch", "--show-current"): _ok("feature/demo\n"),
            ("fetch", "-q", "origin", "main:main"): _ok(),
            ("rev-list", "--count", "HEAD..origin/main"): _ok("12\n"),
            ("rev-parse", "--short", "HEAD"): _ok("1111111\n"),
            ("rev-parse", "--short", "origin/main"): _ok("2222222\n"),
        }
    )
    payload = json.loads(out)["hookSpecificOutput"]
    assert payload["hookEventName"] == "SessionStart"
    assert "12 commit(s) behind origin/main" in payload["additionalContext"]
    assert "1111111" in payload["additionalContext"]
    assert "2222222" in payload["additionalContext"]


def test_falls_back_to_plain_fetch_when_local_main_cannot_fast_forward(run) -> None:
    out = run(
        {
            ("branch", "--show-current"): _ok("feature/demo\n"),
            ("fetch", "-q", "origin", "main:main"): _fail(),
            ("fetch", "-q", "origin", "main"): _ok(),
            ("rev-list", "--count", "HEAD..origin/main"): _ok("3\n"),
            ("rev-parse", "--short", "HEAD"): _ok("aaaaaaa\n"),
            ("rev-parse", "--short", "origin/main"): _ok("bbbbbbb\n"),
        }
    )
    payload = json.loads(out)["hookSpecificOutput"]
    assert "3 commit(s) behind origin/main" in payload["additionalContext"]


def test_stays_silent_when_up_to_date(run) -> None:
    out = run(
        {
            ("branch", "--show-current"): _ok("main\n"),
            ("fetch", "-q", "origin", "main"): _ok(),
            ("rev-list", "--count", "HEAD..origin/main"): _ok("0\n"),
        }
    )
    assert out == ""


def test_stays_silent_when_offline(run) -> None:
    out = run(
        {
            ("branch", "--show-current"): _ok("main\n"),
            ("fetch", "-q", "origin", "main"): _fail(),
        }
    )
    assert out == ""
