"""A long chat opens fast and stays light: the last messages drawn at once and the older ones when
the page is idle, emoji far from sight not fetched, sticky dates without a blur, and a change of a
long chat naming fewer messages for its motion."""

import re
from pathlib import Path

STATIC = Path(__file__).resolve().parents[2] / "src" / "shop_bot" / "webchat" / "static"
FEED = (STATIC / "feed.js").read_text(encoding="utf-8")
CHAT = (STATIC / "chat.js").read_text(encoding="utf-8")
EMOJI = (STATIC / "emoji.js").read_text(encoding="utf-8")
CSS = (STATIC / "chat.css").read_text(encoding="utf-8")


def _body(source: str, head: str) -> str:
    start = source.index(head)
    return source[start : source.index("\n  }\n", start)]


def test_the_last_messages_are_drawn_first_and_the_rest_when_idle() -> None:
    assert int(re.search(r"^const FIRST = (\d+);", FEED, re.M).group(1)) <= 30
    assert "requestIdleCallback" in FEED and "setTimeout(work" in FEED  # Safari before 18.4
    later = _body(FEED, "  later(messages, cut) {")
    # the view keeps its distance from the bottom while the older ones are put above it
    assert later.index("el.scrollHeight - el.scrollTop") < later.index("el.prepend(")
    assert later.index("el.prepend(") < later.index("el.scrollTop = el.scrollHeight - below")
    assert "mine !== this.fills" in later  # a newer drawing cancels the older one's
    # a chat kept scrolled up is drawn whole: its place is not at the bottom
    assert "this.later(messages, from ? 0" in _body(FEED, "  reset(messages, from = 0) {")
    assert "this.older.length" in _body(FEED, "  get size() {")
    assert "this.older.find(" in _body(FEED, "  put(id, body) {")
    assert "this.older = this.older.filter(" in _body(FEED, "  remove(id) {")
    # the snapshot keeps the messages not drawn yet too
    assert "this.bodies.keys()" in _body(FEED, "  messages(count) {")


def test_the_chat_is_laid_out_unseen_while_the_server_is_asked() -> None:
    enter = CHAT[CHAT.index("export async function enter()") :]
    assert enter.index("veil();") < enter.index("await refresh()")
    assert "pointer-events: none" in re.search(r"^\.app\.veiled \{([^}]*)\}", CSS, re.M).group(1)


def test_emoji_far_from_sight_wait_and_a_refused_one_is_asked_once() -> None:
    draw = EMOJI[EMOJI.index("function drawImage(") :]
    assert draw.index('img.loading = "lazy"') < draw.index("img.src")
    assert 'img.decoding = "async"' in draw
    failed = draw[draw.index("img.onerror") :]
    assert failed.index("refused(img.src)") < failed.index("drawVideo(")
    assert "responseStatus" in EMOJI


def test_the_sticky_date_is_opaque_and_draws_no_blur() -> None:
    day = re.search(r"^\.day \{([^}]*)\}", CSS, re.M).group(1)
    assert "backdrop-filter" not in day
    assert "background: linear-gradient(var(--chip), var(--chip)), var(--wall-1)" in day


def test_a_long_chat_names_less_for_its_motion() -> None:
    assert int(re.search(r"^const LONG = (\d+);", FEED, re.M).group(1)) >= 30
    near = _body(FEED, "  near() {")
    assert "items.length > LONG ? 0.25 : 1" in near
