"""Which of the game's page tests a pull request runs, and on how many machines (scripts/night_parts.py)."""

import importlib.util
from pathlib import Path

import pytest

ROOT = Path(__file__).parents[2]
_SPEC = importlib.util.spec_from_file_location("night_parts", ROOT / "scripts" / "night_parts.py")
assert _SPEC and _SPEC.loader
night_parts = importlib.util.module_from_spec(_SPEC)
_SPEC.loader.exec_module(night_parts)

E2E = "prototypes/minigames-next/tests/e2e/"


def _listed(spec: str, count: int) -> str:
    return "".join(f"  {spec}.spec.ts:{n}:3 › a group › a test {n}\n" for n in range(1, count + 1))


@pytest.mark.parametrize(
    "paths",
    [
        [f"{E2E}sapper.spec.ts"],
        [f"{E2E}sapper.spec.ts", "prototypes/minigames-next/src/scenes/home.ts"],
        # imported by the specs that need it, and Playwright follows imports
        [f"{E2E}langs.ts"],
    ],
)
def test_changed_specs_run_alone(paths: list[str]) -> None:
    assert night_parts.only(paths, "HEAD^1") == "--only-changed=HEAD^1"


@pytest.mark.parametrize("path", sorted(night_parts.WHOLE))
def test_what_every_test_stands_on_runs_them_all(path: str) -> None:
    assert night_parts.only([f"{E2E}sapper.spec.ts", path], "HEAD^1") == ""
    # a file renamed or removed would leave its rule here silently dead
    assert (ROOT / path).is_file()


def test_machines_follow_the_tests_time() -> None:
    assert night_parts.machines("Listing tests:\nTotal: 0 tests in 0 files\n") == 0
    assert night_parts.machines(_listed("crisp", 2)) == 1
    # as many tests, but each a minute and a half
    assert night_parts.machines(_listed("withdraw", 40)) > night_parts.machines(
        _listed("ribbon", 40)
    )
    # a spec never seen before is counted too
    assert night_parts.machines(_listed("brand-new", 200)) > 1


def test_prints_what_the_workflow_reads(capsys: pytest.CaptureFixture[str]) -> None:
    night_parts.main(["night_parts", "only", "HEAD^1"], f"{E2E}nav.spec.ts\0")
    night_parts.main(["night_parts", "only", "HEAD^1"], f"{E2E}nav.spec.ts\0{E2E}helpers.ts\0")
    night_parts.main(["night_parts", "deal"], _listed("sapper", 36))
    night_parts.main(["night_parts", "deal", "--may-be-empty"], "")
    assert capsys.readouterr().out.splitlines() == [
        "only=--only-changed=HEAD^1",
        "only=",
        "parts=[1, 2]",
        "parts=[]",
    ]


def test_an_empty_full_run_is_red() -> None:
    with pytest.raises(SystemExit, match="cannot be empty"):
        night_parts.main(["night_parts", "deal"], "Listing tests:\n")
    with pytest.raises(SystemExit):
        night_parts.main(["night_parts"], "")
