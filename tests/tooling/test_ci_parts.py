"""Which parts of the project CI checks for a change (scripts/ci_parts.py)."""

import importlib.util
from pathlib import Path

import pytest

_SPEC = importlib.util.spec_from_file_location(
    "ci_parts", Path(__file__).parents[2] / "scripts" / "ci_parts.py"
)
assert _SPEC and _SPEC.loader
ci_parts = importlib.util.module_from_spec(_SPEC)
_SPEC.loader.exec_module(ci_parts)

GAME_SOURCE = "prototypes/minigames-next/src/scenes/home.ts"
GAME_BUILD = "src/shop_bot/webapp/next/index.html"


@pytest.mark.parametrize(
    ("paths", "bot", "game"),
    [
        ([GAME_SOURCE, GAME_BUILD], False, True),
        (["src/shop_bot/handlers/user/start.py"], True, False),
        (["src/shop_bot/webchat/page.py", "alembic/versions/x.py"], True, False),
        ([GAME_SOURCE, "src/shop_bot/services/screens.py"], True, True),
        # the API between the bot and the game, and CI itself: everything
        (["src/shop_bot/webapp/api.py"], True, True),
        ([".github/workflows/ci.yml"], True, True),
        (["scripts/ci_parts.py"], True, True),
        # never seen before: the bot's checks run
        (["something/new.txt"], True, False),
        ([], False, False),
    ],
)
def test_parts(paths: list[str], bot: bool, game: bool) -> None:
    assert ci_parts.parts(paths) == (bot, game)


def test_reads_the_list_git_prints(capsys: pytest.CaptureFixture[str]) -> None:
    ci_parts.main(["ci_parts"], f"{GAME_SOURCE}\0{GAME_BUILD}\0")
    assert capsys.readouterr().out.split() == ["bot=false", "game=true"]
    ci_parts.main(["ci_parts"], f"{GAME_SOURCE}\0src/видео с пробелом.py\0")
    assert capsys.readouterr().out.split() == ["bot=true", "game=true"]


def test_everything_is_checked_without_a_base(capsys: pytest.CaptureFixture[str]) -> None:
    ci_parts.main(["ci_parts", "--all"], "")
    assert capsys.readouterr().out.split() == ["bot=true", "game=true"]
