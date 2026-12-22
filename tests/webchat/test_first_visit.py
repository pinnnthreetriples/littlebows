"""What a first visit to the site downloads: little before the first paint, the rest later.

The shop's animated picture comes after the page has loaded, in the still's place; the flags'
font preloaded is the small one of the languages' flags; the buttons draw no blur; «я не робот»
is solved ahead, as soon as the sign-in shows; the emoji pictures' addresses follow the drawing (render.py)."""

import re
from pathlib import Path

import pytest
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.services.i18n import LANGS
from shop_bot.webchat import page, render
from tests.webchat.test_emoji import EmojiTelegram, served

STATIC = Path(__file__).resolve().parents[2] / "src" / "shop_bot" / "webchat" / "static"
CSS = (STATIC / "chat.css").read_text(encoding="utf-8")
HTML = (STATIC / "index.html").read_text(encoding="utf-8")
FACE = re.compile(r"@font-face \{([^}]*)\}")
FLAG = re.compile("[\U0001f1e6-\U0001f1ff]")


def _rule(selector: str) -> str:
    found = re.search(rf"^{re.escape(selector)} \{{([^}}]*)\}}", CSS, re.M)
    assert found, selector
    return found.group(1)


def test_the_page_paints_the_still_avatar_and_animates_it_after_the_load() -> None:
    assert (STATIC / "avatar-still.webp").stat().st_size < 5_000
    assert (STATIC / "avatar.webp").stat().st_size < 100_000
    assert '<div class="logo ava bot" aria-hidden="true"></div>' in HTML  # sign-in, moved
    assert '<link rel="preload" href="{{v}}avatar-still.webp" as="image"' in HTML
    assert "avatar.webp" not in HTML
    assert 'url("avatar-still.webp")' in _rule(".ava.bot")
    assert "opacity: 0; transition: opacity var(--dur-fast)" in _rule(".ava.bot::after")
    assert 'url("avatar.webp")' in _rule(".ava-moving .ava.bot::after")  # fades in over the still
    assert CSS.count('url("avatar.webp")') == 1
    script = (STATIC / "avatar.js").read_text(encoding="utf-8")
    assert 'addEventListener("load"' in script and "requestIdleCallback" in script
    swap = script[script.index("async function swap()") :]
    # decoded first, then swapped: nothing blinks
    assert swap.index("await picture.decode()") < swap.index('classList.add("ava-moving")')
    # after the sign-in's own downloads: the server's hello and the «Я не робот» script
    assert "animateAvatar(greeting());" in (STATIC / "chat.js").read_text(encoding="utf-8")
    assert "await settled();" in (STATIC / "gate.js").read_text(encoding="utf-8")


def _letters(unicode_range: str) -> set[str]:
    found = set()
    for start, end in re.findall(r"U\+([0-9A-F]+)(?:-([0-9A-F]+))?", unicode_range):
        found |= {chr(c) for c in range(int(start, 16), int(end or start, 16) + 1)}
    return found


def test_only_the_languages_flags_are_preloaded_the_others_fall_back() -> None:
    full, languages = FACE.findall(CSS)  # the later face is tried first
    assert 'url("vendor/TwemojiCountryFlags.woff2")' in full
    assert 'url("vendor/TwemojiCountryFlags-languages.woff2")' in languages
    needed = {char for label in LANGS.values() for char in FLAG.findall(label)}
    covered = _letters(re.search(r"unicode-range:([^;]*)", languages).group(1))
    assert needed == covered
    assert _letters(re.search(r"unicode-range:([^;]*)", full).group(1)) > covered
    preloaded = re.findall(r'<link rel="preload" href="\{\{v\}\}([^"]+)" as="font"', HTML)
    assert preloaded == ["vendor/TwemojiCountryFlags-languages.woff2"]
    assert (STATIC / "vendor" / "TwemojiCountryFlags-languages.woff2").stat().st_size < 40_000
    license_note = (STATIC / "vendor" / "TwemojiCountryFlags.LICENSE.md").read_text("utf-8")
    assert "TwemojiCountryFlags-languages.woff2` is a subset" in license_note


def test_the_buttons_draw_no_blur() -> None:
    assert "backdrop-filter" not in _rule(".ib")


def test_the_check_is_solved_ahead_when_the_sign_in_shows() -> None:
    gate = (STATIC / "gate.js").read_text(encoding="utf-8")
    show_gate = gate[gate.index("export function showGate") :]
    show_gate = show_gate[: show_gate.index("\n}\n")]
    assert 'prepare($("gate-check"))' in show_gate
    check = (STATIC / "check.js").read_text(encoding="utf-8")
    assert f'const SRC = "{page.CHECK_SCRIPT}";' in check  # the preloaded script is this one
    assert "LOAD_WAIT" in check and "SOLVE_WAIT" in check  # a silent Cloudflare is given up on


def test_the_emoji_addresses_follow_the_drawing() -> None:
    script = (STATIC / "emoji.js").read_text(encoding="utf-8")
    assert f'const DRAWN = "/w/emoji/v{render.VERSION}";' in script
    assert f"const SIZE = {render.SIZE};" in script
    assert "${DRAWN}/custom/${id}.webp" in script and "${DRAWN}/anim/${key}.webp" in script


async def test_fonts_are_served_as_fonts(
    sessionmaker: async_sessionmaker, tmp_path, monkeypatch: pytest.MonkeyPatch
) -> None:
    async with served(sessionmaker, tmp_path, monkeypatch, EmojiTelegram()) as site:
        for name in ("TwemojiCountryFlags-languages.woff2", "TwemojiCountryFlags.woff2"):
            answer = await site.get(f"{page.PREFIX}vendor/{name}")
            assert answer.status == 200 and answer.headers["Content-Type"] == "font/woff2", name
        picture = await site.get(f"{page.PREFIX}avatar-still.webp")
        assert picture.headers["Content-Type"] == "image/webp"
