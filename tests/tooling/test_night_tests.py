"""Which of the game's night tests a pull request runs (scripts/night_tests.py)."""

import importlib.util
from collections import Counter
from pathlib import Path

import pytest

_SPEC = importlib.util.spec_from_file_location(
    "night_tests", Path(__file__).parents[2] / "scripts" / "night_tests.py"
)
assert _SPEC and _SPEC.loader
night_tests = importlib.util.module_from_spec(_SPEC)
_SPEC.loader.exec_module(night_tests)

E2E = "prototypes/minigames-next/tests/e2e/"
SIZES = {"lengths": 144, "memory": 1, "nav": 12, "sapper": 36, "withdraw": 40}
TESTS = [
    f"{name}.spec.ts:{n}:3 › {name} › №{n}" for name, size in SIZES.items() for n in range(size)
]


def files(tests: list[str]) -> Counter[str]:
    return Counter(test.split(".")[0] for test in tests)


def run(tmp_path: Path, printed: str, *options: str, changed: str = "") -> list[str]:
    source, target = tmp_path / "listed.txt", tmp_path / "chosen.txt"
    source.write_text(printed, encoding="utf-8")
    night_tests.main(["night_tests", str(source), str(target), *options], changed)
    return target.read_text(encoding="utf-8").splitlines()


def test_an_edited_file_runs_whole_and_alone() -> None:
    chosen = night_tests.for_change(TESTS, [f"{E2E}sapper.spec.ts", "src/shop_bot/main.py"])
    assert files(chosen) == {"sapper": 36}


def test_many_edited_files_share_four_machines_and_none_is_left_out() -> None:
    chosen = night_tests.for_change(TESTS, [f"{E2E}{name}.spec.ts" for name in SIZES])
    assert len(chosen) == len(set(chosen)) == night_tests.MOST
    got = files(chosen)
    assert got["memory"] == 1  # it leaves the rest of its part to the others
    assert {got["nav"], got["sapper"], got["withdraw"], got["lengths"]} <= {11, 12, 13}


def test_a_part_of_a_file_has_every_screen_and_every_size() -> None:
    screens, sizes = ["windows", "sheets", "almost", "deck", "room", "trio"], ["390x844", "320x480"]
    tests = [
        f"lengths.spec.ts:154:7 › {screen} {language} {size}"
        for language in ["ru", "en", "de", "ar", "tr", "uk", "es", "pt", "fr", "it", "pl", "hi"]
        for size in sizes
        for screen in screens
    ]
    chosen = night_tests.for_change(tests, [f"{E2E}lengths.spec.ts"])
    assert len(chosen) == night_tests.MOST
    assert {*screens, *sizes} <= {word for test in chosen for word in test.split()}
    # the same ones when lines move
    moved = [test.replace(":154:", ":160:") for test in tests]
    assert night_tests.for_change(moved, [f"{E2E}lengths.spec.ts"]) == [
        test.replace(":154:", ":160:") for test in chosen
    ]


@pytest.mark.parametrize(
    "path",
    [
        f"{E2E}helpers.ts",
        "prototypes/minigames-next/playwright.night.config.ts",
        ".github/workflows/game-nightly.yml",
        "scripts/night_tests.py",
    ],
)
def test_what_all_tests_share_runs_a_few_of_them_all(path: str) -> None:
    chosen = night_tests.for_change(TESTS, [path])
    assert len(chosen) == night_tests.DAY
    assert {"lengths", "sapper", "withdraw"} <= set(files(chosen))
    both = night_tests.for_change(TESTS, [path, f"{E2E}nav.spec.ts"])
    assert files(both)["nav"] >= 12
    assert set(chosen) <= set(both)


def test_a_night_runs_every_test(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    printed = "\n".join(
        ["Listing tests:", *(f"  {test}" for test in TESTS), "Total: 233 tests in 5 files"]
    )
    assert run(tmp_path, printed) == TESTS
    assert capsys.readouterr().out == "machines=[1, 2, 3, 4, 5, 6, 7]\n"


def test_a_pull_request_reads_the_list_git_prints(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    printed = "\n".join(TESTS)
    assert len(run(tmp_path, printed, "--changed", changed=f"{E2E}sapper.spec.ts\0")) == 36
    assert capsys.readouterr().out == "machines=[1, 2, 3]\n"
    # an edited spec the night leaves out: no machine at all
    assert run(tmp_path, printed, "--changed", changed=f"{E2E}pay-shots.spec.ts\0") == []
    assert capsys.readouterr().out == "machines=[]\n"


def test_no_tests_listed_is_an_error_not_a_green_night(tmp_path: Path) -> None:
    with pytest.raises(SystemExit, match="Playwright found none"):
        run(tmp_path, "Listing tests:\nTotal: 0 tests in 0 files")
