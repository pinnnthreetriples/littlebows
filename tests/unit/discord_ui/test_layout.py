import logging

import pytest
from aiogram.types import MessageEntity

from shop_bot.discord_ui.layout import DButton, parse_custom_id, to_discord
from shop_bot.keyboards.callbacks import LangCb, NavCb, NoopCb, SysCb
from shop_bot.services.render import BLANK, EMPTY_TEXT, BtnSpec, Media, Rendered


def one(spec: BtnSpec) -> DButton:
    rows = to_discord(Rendered("t", rows=[[spec]])).rows
    assert rows
    return rows[0][0]


def test_content_is_markdown() -> None:
    entity = MessageEntity(type="bold", offset=0, length=2)
    assert to_discord(Rendered("hi there", [entity])).content == "**hi** there"


def test_empty_placeholders_become_zero_width_space() -> None:
    assert to_discord(Rendered(EMPTY_TEXT)).content == "​"
    assert to_discord(Rendered("")).content == "​"
    assert to_discord(Rendered(f"a{BLANK}")).content == "a"


def test_long_text_becomes_an_embed_fitted_to_4096() -> None:
    screen = to_discord(Rendered("a" * 5000))
    assert screen.content == "" and screen.description is not None
    assert len(screen.description) == 4096 and screen.photo is None
    assert to_discord(Rendered("a" * 2000)).description is None


def test_photo_screen_is_an_embed_even_when_short() -> None:
    screen = to_discord(Rendered("hi", photo="AgAC"))
    assert (screen.content, screen.description, screen.photo) == ("", "hi", "AgAC")
    assert to_discord(Rendered(EMPTY_TEXT, photo="AgAC")).description == "​"


def test_pending_language_pick_round_trip() -> None:
    assert parse_custom_id("lp:de:sys:buy:3") == ("lang", "de|sys|buy", 3)
    assert parse_custom_id("lp:de:nav:a:b:0") == ("lang", "de|nav|a:b", 0)
    for bad in ("lp:de:x:buy:3", "lp:de:sys:buy:x", "lp:de:sys", "lp:de:sys::1"):
        assert parse_custom_id(bad) is None


def test_callback_button_and_styles() -> None:
    cb = NavCb(key="home").pack()
    assert one(BtnSpec("Go", callback=cb)) == DButton("Go", cb, None, "secondary", None)
    for style in ("primary", "success", "danger"):
        assert one(BtnSpec("Go", callback=cb, style=style)).style == style
    assert one(BtnSpec("Go", callback=cb, style="weird")).style == "secondary"


def test_url_and_web_app_are_link_buttons() -> None:
    assert one(BtnSpec("Site", url="https://a.io")) == DButton("Site", None, "https://a.io", "link")
    app = one(BtnSpec("App", web_app="https://b.io", callback="x"))
    assert app == DButton("App", None, "https://b.io", "link")


def test_button_without_action_is_dropped() -> None:
    assert to_discord(Rendered("t", rows=[[BtnSpec("x")]])).rows == []


def test_long_callback_dropped_with_warning(caplog: pytest.LogCaptureFixture) -> None:
    with caplog.at_level(logging.WARNING):
        assert to_discord(Rendered("t", rows=[[BtnSpec("x", callback="c" * 101)]])).rows == []
    assert "too long" in caplog.text
    assert one(BtnSpec("x", callback="c" * 100)).custom_id == "c" * 100


def test_empty_label_gets_bullet() -> None:
    assert one(BtnSpec(BLANK, callback="a")).label == "•"
    assert one(BtnSpec("  ", callback="a")).label == "•"


def test_long_label_truncated() -> None:
    assert len(one(BtnSpec("x" * 200, callback="a")).label) == 80


def test_leading_emoji_moves_to_emoji_field() -> None:
    button = one(BtnSpec("🛍 Shop", callback="a"))
    assert (button.label, button.emoji) == ("Shop", "🛍")


def test_emoji_only_label_stays_label() -> None:
    button = one(BtnSpec("🛍", callback="a"))
    assert (button.label, button.emoji) == ("🛍", None)


def test_row_split_in_fives() -> None:
    row = [BtnSpec(str(i), callback=f"c{i}") for i in range(7)]
    rows = to_discord(Rendered("t", rows=[row])).rows
    assert [len(r) for r in rows] == [5, 2]


def test_at_most_five_rows(caplog: pytest.LogCaptureFixture) -> None:
    rows = [[BtnSpec(str(i), callback=f"c{i}")] for i in range(8)]
    with caplog.at_level(logging.WARNING):
        result = to_discord(Rendered("t", rows=rows)).rows
    assert len(result) == 5
    assert result[0][0].label == "0"
    assert "button rows" in caplog.text


def test_parse_custom_id() -> None:
    assert parse_custom_id(NavCb(key="home").pack()) == ("nav", "home", 0)
    assert parse_custom_id(SysCb(name="buy", arg=7).pack()) == ("sys", "buy", 7)
    assert parse_custom_id(SysCb(name="x").pack()) == ("sys", "x", 0)
    assert parse_custom_id(LangCb(code="ru").pack()) == ("lang", "ru", 0)


def test_parse_custom_id_rejects_others() -> None:
    assert parse_custom_id(NoopCb().pack()) is None
    assert parse_custom_id("garbage") is None
    assert parse_custom_id("s:name:notanumber") is None
    assert parse_custom_id("") is None


def test_a_drawn_picture_rides_as_an_upload() -> None:
    screen = to_discord(Rendered("hi", media=Media("card:1", upload=b"png")))
    assert (screen.content, screen.description, screen.photo) == ("", "hi", None)
    assert screen.upload == b"png"
    assert to_discord(Rendered("hi", media=Media("AgAC"))).upload is None
