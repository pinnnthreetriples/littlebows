"""The Claude Code hook that asks for a memory update when a pull request opens and after it."""

import importlib.util
import io
import json
import sys
from pathlib import Path

import pytest

_SPEC = importlib.util.spec_from_file_location(
    "memory", Path(__file__).parents[2] / ".claude" / "hooks" / "memory.py"
)
assert _SPEC and _SPEC.loader
memory = importlib.util.module_from_spec(_SPEC)
_SPEC.loader.exec_module(memory)


@pytest.fixture
def run(monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]):
    def hook(command: str, mex: str | None = "mex", event_name: str = "PostToolUse") -> str:
        monkeypatch.setattr(memory.shutil, "which", lambda name: mex)
        event = json.dumps({"hook_event_name": event_name, "tool_input": {"command": command}})
        monkeypatch.setattr(sys, "stdin", io.StringIO(event))
        memory.main()
        return capsys.readouterr().out

    return hook


@pytest.mark.parametrize(
    "command",
    [
        "gh pr create --title x --body y",
        "rtk gh pr create --fill",
        "git push -u origin feature/x && gh pr create --fill",
        "git push -q | tail -2; timeout 40 gh pr create --base main",
        "timeout -k 5 40s rtk gh pr create --fill",
    ],
)
def test_reminds_after_a_pull_request_is_opened(command: str, run) -> None:
    output = json.loads(run(command))["hookSpecificOutput"]
    assert output["hookEventName"] == "PostToolUse"
    assert "mex check" in output["additionalContext"]


@pytest.mark.parametrize(
    "command",
    [
        "git push",
        "git -C ../other push -q origin fix/x",
        "git commit -qm 'Fix the red check' && timeout 60 git push",
        "gh pr merge 7 --merge",
        "if gh pr checks 7; then gh pr merge 7 --merge; fi",
        "bash scripts/deploy.sh 2>&1 | tail -20",
        "cd ../main && bash ./scripts/deploy.sh",
    ],
)
def test_reminds_of_what_came_up_after_the_pull_request_opened(command: str, run) -> None:
    context = json.loads(run(command))["hookSpecificOutput"]["additionalContext"]
    assert context == memory.LATER


def test_reminds_after_a_command_that_failed(run) -> None:
    """A deploy that broke is what the memory needs most."""
    output = json.loads(run("bash scripts/deploy.sh", event_name="PostToolUseFailure"))
    assert output["hookSpecificOutput"] == {
        "hookEventName": "PostToolUseFailure",
        "additionalContext": memory.LATER,
    }


def test_a_pull_request_that_did_not_open_is_not_called_open(run) -> None:
    assert run("git push && gh pr create --fill", event_name="PostToolUseFailure") == ""


@pytest.mark.parametrize(
    "command",
    [
        "gh pr view 7",
        "git commit -m 'gh pr create'",
        "cat scripts/deploy.sh",
        "bash -n scripts/deploy.sh",
        "git stash push -m x",
        "",
    ],
)
def test_stays_silent_on_other_commands(command: str, run) -> None:
    assert run(command) == ""


def test_stays_silent_without_mex(run) -> None:
    assert run("gh pr create --fill", mex=None) == ""
