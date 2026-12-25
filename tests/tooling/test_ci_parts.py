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
    ("paths", "bot", "game", "build"),
    [
        ([GAME_SOURCE], False, True, False),
        # the build's own pull request: the sources have passed the tests, the build is compared with CI's own
        ([GAME_BUILD, "src/shop_bot/webapp/next.source"], False, False, True),
        ([GAME_SOURCE, GAME_BUILD], False, True, True),
        (["src/shop_bot/handlers/user/start.py"], True, False, False),
        (["src/shop_bot/webchat/page.py", "alembic/versions/x.py"], True, False, False),
        ([GAME_SOURCE, "src/shop_bot/services/screens.py"], True, True, False),
        # the API between the bot and the game, and CI itself: everything
        (["src/shop_bot/webapp/api.py"], True, True, False),
        (["src/shop_bot/webapp/next_game.py"], True, True, False),
        ([".github/workflows/ci.yml"], True, True, False),
        (["scripts/ci_parts.py"], True, True, False),
        # never seen before: the bot's checks run
        (["something/new.txt"], True, False, False),
        ([], False, False, False),
    ],
)
def test_parts(paths: list[str], bot: bool, game: bool, build: bool) -> None:
    assert ci_parts.parts(paths) == (bot, game, build)


def test_reads_the_list_git_prints(capsys: pytest.CaptureFixture[str]) -> None:
    ci_parts.main(["ci_parts"], f"{GAME_SOURCE}\0{GAME_BUILD}\0")
    assert capsys.readouterr().out.split() == ["bot=false", "game=true", "build=true"]
    ci_parts.main(["ci_parts"], f"{GAME_SOURCE}\0src/видео с пробелом.py\0")
    assert capsys.readouterr().out.split() == ["bot=true", "game=true", "build=false"]


def test_everything_is_checked_without_a_base(capsys: pytest.CaptureFixture[str]) -> None:
    ci_parts.main(["ci_parts", "--all"], "")
    assert capsys.readouterr().out.split() == ["bot=true", "game=true", "build=true"]
