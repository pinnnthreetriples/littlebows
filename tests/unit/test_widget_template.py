"""The HTML of the video card: the limits of the platform, the rules of the design, and nothing that
could run text a buyer controls (spec, section 4 and test 13)."""

import re
import zlib

import pytest

from shop_bot.services.i18n import BASE, LANGS, using
from shop_bot.services.widgets import render
from shop_bot.services.widgets.texts import texts

SOURCE = render.TEMPLATE.read_text(encoding="utf-8")
# Not drawn by the widget engine, or counted as heavy (spec, section 4; PR 0 findings).
FORBIDDEN = (
    "mask-image",
    "clip-path",
    "filter",
    "backdrop",
    "@font-face",
    "text-shadow",
    "opacity",
    "<image",
    "<mask",
    "<pattern",
    "<marker",
    "<clippath",
    "perspective",
    "rotate3d",
    "translate3d",
)
NEVER_IN_SCRIPT = (
    "innerHTML",
    "outerHTML",
    "insertAdjacentHTML",
    "document.write",
    "eval(",
    "Function(",
)


@pytest.mark.parametrize("lang", LANGS)
def test_the_page_fits_the_limits_for_every_language(lang: str) -> None:
    html = render.page(lang)
    plain, packed = render.sizes(html)
    assert plain <= 30000, f"{lang}: {plain} bytes"
    assert packed <= 3800, f"{lang}: {packed} bytes after zlib"
    assert render.fits(html)
    assert "\x00" not in html and not re.search(r"\{\{[A-Z]+\}\}", html)  # every hole is filled


@pytest.mark.parametrize("lang", LANGS)
def test_every_language_has_every_word_and_the_right_direction(lang: str) -> None:
    html = render.page(lang)
    assert f'lang="{lang}"' in html
    assert ('dir="rtl"' in html) == (lang == "ar")
    with using(lang):
        words = texts()
    with using(BASE):
        russian = texts()
    assert words.keys() == russian.keys() and all(text.strip() for text in words.values())
    if lang != BASE:
        assert words["h"] != russian["h"], f"{lang}: the title is not translated"


def test_an_unknown_language_is_the_base_one() -> None:
    assert render.page("xx") == render.page(BASE)


def test_the_template_uses_no_forbidden_drawing_feature() -> None:
    lowered = SOURCE.lower()
    found = [word for word in FORBIDDEN if word.lower() in lowered]
    assert not found, f"the widget engine does not draw these: {found}"
    assert not re.search(r"\d\s*vh\b", SOURCE), "vh is not available"
    assert "var(--" not in SOURCE, "CSS variables are not verified in the widget engine"


def test_the_button_pay_opens_a_telegram_link_not_a_plain_one() -> None:
    assert "openTelegramLink(S.u)" in SOURCE
    assert "openLink" not in SOURCE  # a t.me link is refused there (PR 0 findings)
    # straight in the click handler, not after a timer or a promise
    assert "if(k=='inv'){if(S.u)W.openTelegramLink(S.u);else go('v1:o');return}" in SOURCE


def test_the_script_never_builds_markup_from_text() -> None:
    script = SOURCE[SOURCE.index("<script>") :]
    assert not [word for word in NEVER_IN_SCRIPT if word in script]
    assert script.count("textContent") == 1  # one helper sets every text: the state is only data
    assert "createElement" not in script and "document.write" not in script


def test_every_key_the_script_reads_is_a_word_the_page_carries() -> None:
    used = set(re.findall(r"\bT\.(\w+)", SOURCE))
    assert used == set(texts()), f"unused: {set(texts()) - used}, missing: {used - set(texts())}"


def test_everything_that_is_touched_is_at_least_44_pixels_big() -> None:
    css = SOURCE[SOURCE.index("<style>") : SOURCE.index("</style>")]
    rules = {
        ".cnt button": r"\.cnt button\{width:44px;height:44px",
        ".chips button": r"\.chips button\{height:44px;min-width:44px",
        "main button": r"\.m,\.g\{width:100%;height:56px",
        "second button": r"\.s2\{width:100%;height:44px",
    }
    for name, pattern in rules.items():
        assert re.search(pattern, css), f"{name} is smaller than 44 px"
    buttons = re.findall(r"<button[^>]*>", SOURCE)
    assert len(buttons) == 7  # minus, plus, three chips, the main button and the second one


def test_the_motion_is_switched_off_for_people_who_ask_for_it() -> None:
    assert "prefers-reduced-motion:reduce" in SOURCE


def test_the_text_that_is_put_in_cannot_close_the_script() -> None:
    assert "</script" not in render.page(BASE).split("<script>")[1].rsplit("</script>", 1)[0]


def test_the_packed_size_is_what_the_platform_measures() -> None:
    html = render.page(BASE)
    assert render.sizes(html)[1] == len(zlib.compress(html.encode(), 9))
