"""What main does not check a second time, because a pull request passed it on the same files (scripts/ci_proven.py)."""

import importlib.util
import re
import subprocess
from pathlib import Path
from typing import Any

import pytest

_SPEC = importlib.util.spec_from_file_location(
    "ci_proven", Path(__file__).parents[2] / "scripts" / "ci_proven.py"
)
assert _SPEC and _SPEC.loader
ci_proven = importlib.util.module_from_spec(_SPEC)
_SPEC.loader.exec_module(ci_proven)

BOT = ["python-lint", "python (unit-1)", "python (unit-2)", "python (rest)", "python-coverage"]
GAME = ["game", "game-bot (1)", "game-bot (2)"]


class GitHub:
    """One artifact `tested-tree-T`, its run and the run's jobs; a test spoils what it is about."""

    def __init__(self, passed: list[str], skipped: list[str]) -> None:
        self.artifacts = [{"workflow_run": {"id": 7, "head_repository_id": 1, "repository_id": 1}}]
        self.run = {
            "id": 7,
            "event": "pull_request",
            "path": ".github/workflows/ci.yml",
            "conclusion": "success",
            "run_attempt": 1,
            "html_url": "https://github.com/o/r/actions/runs/7",
        }
        self.jobs = [{"name": n, "conclusion": "success"} for n in ["changes", "secrets", *passed]]
        self.jobs += [{"name": n, "conclusion": "skipped"} for n in skipped]
        self.more_jobs = 0

    def __call__(self, path: str) -> Any:
        if "/artifacts?name=tested-tree-T&" in path:
            return {"artifacts": self.artifacts}
        if path.endswith("/runs/7"):
            return self.run
        assert "/runs/7/jobs?" in path
        return {"total_count": len(self.jobs) + self.more_jobs, "jobs": self.jobs}


def answer(api: Any, capsys: pytest.CaptureFixture[str], bot: str, game: str) -> list[str]:
    ci_proven.main("T", f"bot={bot}\ngame={game}\n", "o/r", api)
    return capsys.readouterr().out.split()


def test_all_parts_passed_in_the_pull_request(capsys: pytest.CaptureFixture[str]) -> None:
    api = GitHub(BOT + GAME, ["python-game"])
    assert answer(api, capsys, "true", "true") == ["bot=proven", "game=proven"]


def test_a_part_the_pull_request_skipped_is_checked(capsys: pytest.CaptureFixture[str]) -> None:
    only_bot = GitHub(BOT, ["game", "game-bot", "python-game"])
    assert answer(only_bot, capsys, "true", "true") == ["bot=proven", "game=true"]
    only_game = GitHub([*GAME, "python-game"], ["python-lint", "python", "python-coverage"])
    assert answer(only_game, capsys, "true", "true") == ["bot=true", "game=proven"]


def test_only_the_game_changed(capsys: pytest.CaptureFixture[str]) -> None:
    """The bot's tests that read the game's build are not repeated either, once they have passed."""
    api = GitHub([*GAME, "python-game"], ["python-lint", "python", "python-coverage"])
    assert answer(api, capsys, "false", "true") == ["bot=proven", "game=proven"]
    without = GitHub(GAME, ["python-game"])
    assert answer(without, capsys, "false", "true") == ["bot=false", "game=proven"]


@pytest.mark.parametrize("conclusion", ["failure", "cancelled", "skipped", None])
def test_one_machine_of_a_matrix_did_not_pass(
    capsys: pytest.CaptureFixture[str], conclusion: str | None
) -> None:
    api = GitHub(BOT + GAME, [])
    api.jobs[-2]["conclusion"] = conclusion
    assert answer(api, capsys, "true", "true") == ["bot=proven", "game=true"]


@pytest.mark.parametrize(
    ("field", "value"),
    [
        ("event", "push"),
        ("path", ".github/workflows/other.yml"),
        ("conclusion", "failure"),
        ("conclusion", None),
        ("run_attempt", 2),
    ],
)
def test_another_kind_of_run_proves_nothing(
    capsys: pytest.CaptureFixture[str], field: str, value: str | int | None
) -> None:
    api = GitHub(BOT + GAME, [])
    api.run[field] = value
    assert answer(api, capsys, "true", "true") == ["bot=true", "game=true"]


def test_doubts_mean_a_full_check(capsys: pytest.CaptureFixture[str]) -> None:
    fork = GitHub(BOT + GAME, [])
    fork.artifacts[0]["workflow_run"]["head_repository_id"] = 2
    never = GitHub(BOT + GAME, [])
    never.artifacts = []
    more = GitHub(BOT + GAME, [])
    more.more_jobs = 1

    def offline(path: str) -> Any:
        raise subprocess.CalledProcessError(1, ["gh", "api", path])

    for api in (fork, never, more, offline, lambda path: {}):
        assert answer(api, capsys, "true", "true") == ["bot=true", "game=true"]


def test_what_did_not_change_stays_so(capsys: pytest.CaptureFixture[str]) -> None:
    api = GitHub(BOT + GAME, [])
    assert answer(api, capsys, "true", "false") == ["bot=proven", "game=false"]


def test_every_job_belongs_to_a_part_or_always_runs() -> None:
    """A job added to ci.yml and not named in the script would be skipped on main with nobody asking whether it passed."""
    workflow = Path(__file__).parents[2] / ".github" / "workflows" / "ci.yml"
    jobs = re.findall(
        r"^  ([\w-]+):$", workflow.read_text(encoding="utf-8").split("\njobs:")[1], re.M
    )
    always = {"changes", "secrets", "aislop", "via-pull-request"}
    assert set(jobs) == always | ci_proven.BOT | ci_proven.CONTRACT | ci_proven.GAME
