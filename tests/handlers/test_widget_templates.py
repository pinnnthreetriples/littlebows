"""Every widget page fits Telegram's limits; a new template in the folder is picked up itself."""

from pathlib import Path

import pytest

from shop_bot.services.widgets import templates

PAGES = sorted(templates.TEMPLATES.glob("*.html"))


def test_there_are_templates_to_check() -> None:
    assert {p.stem for p in PAGES} >= {"hello", "probe"}


@pytest.mark.parametrize("page", PAGES, ids=lambda p: p.stem)
def test_the_page_fits_the_limits_of_sendwidget(page: Path) -> None:
    assert templates.problems(page.read_text(encoding="utf-8")) == []


def test_problems_names_each_limit() -> None:
    assert templates.problems("") != []
    assert templates.problems("a\x00b") == ["html has a NUL byte"]
    assert len(templates.problems("я" * 20000)) >= 1
