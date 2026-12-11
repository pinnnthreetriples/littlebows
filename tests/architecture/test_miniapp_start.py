"""How the Mini App starts: scripts that do not block the first paint, the player's modules fetched
in parallel, the confetti and three.js only when a game needs them."""

import re

from tests.architecture.test_miniapp_player_js import JS, OWNER_ONLY, _player_files

INDEX = (JS.parent / "index.html").read_text(encoding="utf-8")
SCRIPT = re.compile(r"<script\b([^>]*)>", re.I)
PRELOAD = re.compile(r"""<link\s+rel="modulepreload"\s+href="js/([^"]+)"\s*>""")


def test_no_classic_script_blocks_the_parser() -> None:
    for attrs in SCRIPT.findall(INDEX):
        if "src=" in attrs and 'type="module"' not in attrs:
            assert re.search(r"\b(defer|async)\b", attrs), f"blocks the first paint: {attrs}"


def test_every_player_module_is_preloaded_and_nothing_else() -> None:
    preloaded = set(PRELOAD.findall(INDEX))
    needed = {path.relative_to(JS).as_posix() for path in _player_files()}
    assert preloaded == needed, f"missing: {needed - preloaded}, extra: {preloaded - needed}"
    assert not {name.rsplit("/", 1)[-1] for name in preloaded} & OWNER_ONLY


def test_the_latin_fonts_of_the_first_screen_are_preloaded() -> None:
    for name in ("manrope", "unbounded"):
        for script in ("cyrillic", "latin"):
            assert f'href="fonts/{name}-{script}.woff2"' in INDEX


def test_the_start_skeleton_is_in_the_page() -> None:
    assert re.search(r'<main id="view">\s*<div class="sk" role="status" aria-busy="true"', INDEX)


def test_the_confetti_loads_when_a_game_opens_not_with_the_page() -> None:
    assert "confetti" not in INDEX
    app = (JS / "app.js").read_text(encoding="utf-8")
    fx = (JS / "fx.js").read_text(encoding="utf-8")
    assert "loadConfetti();" in app
    assert "new URL('../vendor/confetti.browser.min.js', import.meta.url)" in fx


def test_three_is_imported_only_dynamically() -> None:
    static = re.compile(r"""^\s*(?:import|export)\b[^;'"()]*?from\s*['"]three['"]""", re.M)
    for path in JS.rglob("*.js"):
        assert not static.search(path.read_text(encoding="utf-8")), path.name
    assert "await import('three')" in (JS / "games" / "dice.js").read_text(encoding="utf-8")
    assert "three" not in "".join(PRELOAD.findall(INDEX))


def test_telegrams_script_is_loaded_only_inside_telegram() -> None:
    # Outside Telegram (the site's games, Discord) the start never waits for telegram.org: its
    # script is written into the page only with Telegram's launch data (or what it kept for a
    # reload, its app's bridge, its web client's frame), and then still runs before the app.
    tags = re.findall(r"<script\b[^>]*\bsrc=\"https://telegram\.org[^>]*>", INDEX)
    inline = re.findall(r"<script>(.*?)</script>", INDEX, re.S)
    assert len(inline) == 1 and len(tags) == 1 and tags[0] in inline[0]  # no tag of its own
    guard = inline[0][: inline[0].index("document.write(")]
    for sign in ("/tgWebApp/", "__telegram__initParams", "TelegramWebviewProxy", "parent"):
        assert sign in guard, sign
    assert "<script defer src=" in inline[0]  # deferred: the page paints without it
    assert INDEX.index("telegram-web-app.js") < INDEX.index('<script type="module"')
