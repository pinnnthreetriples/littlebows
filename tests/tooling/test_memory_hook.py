"""The Claude Code hook that asks for a memory update once a pull request is opened."""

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
    def hook(command: str, mex: str | None = "mex") -> str:
        monkeypatch.setattr(memory.shutil, "which", lambda name: mex)
        event = json.dumps({"tool_input": {"command": command}})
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
    ],
)
def test_reminds_after_a_pull_request_is_opened(command: str, run) -> None:
    output = json.loads(run(command))["hookSpecificOutput"]
    assert output["hookEventName"] == "PostToolUse"
    assert "mex check" in output["additionalContext"]


@pytest.mark.parametrize("command", ["gh pr view 7", "git commit -m 'gh pr create'", ""])
def test_stays_silent_on_other_commands(command: str, run) -> None:
    assert run(command) == ""


def test_stays_silent_without_mex(run) -> None:
    assert run("gh pr create --fill", mex=None) == ""
