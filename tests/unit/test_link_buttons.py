"""The ready buttons under a broadcast: the catalog, stored dicts and the keyboard they become."""

import pytest

from shop_bot.keyboards.callbacks import NavCb, SysCb
from shop_bot.services import link_buttons as lb
from shop_bot.services.broadcast import parse_link_buttons
from shop_bot.services.errors import Notice
from shop_bot.services.i18n import BASE, LANGS, catalog
from shop_bot.services.render import BtnSpec

URL = "https://games.example.com"
OLD = {"text": "Сайт", "url": "https://example.com"}  # the only kind a row had at first


def test_play_opens_the_mini_app_and_needs_its_address() -> None:
    (row,) = lb.rows([{"preset": "play"}], URL)
    assert row == [BtnSpec("🎮 Играть", web_app=URL, style="success")]
    closed = BtnSpec("🎮 Играть", callback=SysCb(name="games").pack(), style="success")
    # a press shows «Идут технические работы»
    assert lb.rows([{"preset": "play"}], "") == [[closed]]
    assert "play" in [p.key for p in lb.available(URL)]
    assert "play" not in [p.key for p in lb.available("")]


def test_sections_of_the_bot_are_buttons_that_call_the_bot() -> None:
    rows = lb.rows([{"preset": "videos"}, {"preset": "support"}, {"preset": "main"}], URL)
    assert [r[0].callback for r in rows] == [
        SysCb(name="videos").pack(),
        NavCb(key="support").pack(),
        NavCb(key="main").pack(),
    ]


def test_a_preview_keeps_the_admin_where_they_are() -> None:
    (row,) = lb.rows([{"preset": "videos"}], URL, preview=True)
    assert row[0].callback is None and row[0].text == "🎬 Купить видео"
    keyboard = lb.markup([{"preset": "videos"}], URL, preview=True)
    assert keyboard is not None and keyboard.inline_keyboard[0][0].callback_data.startswith("noop")


def test_old_rows_with_a_text_and_a_link_still_work() -> None:
    (row,) = lb.rows([OLD], URL)
    assert row == [BtnSpec("Сайт", url="https://example.com")]
    assert lb.labels([OLD]) == ["Сайт"]
    assert lb.describe([OLD, {"preset": "play"}]) == "🔗 Кнопки: Сайт, 🎮 Играть"
    assert lb.describe([]) == "🔗 Кнопок под сообщением нет."


def test_a_removed_or_unknown_ready_button_is_skipped_not_fatal() -> None:
    assert lb.rows([{"preset": "gone"}, {"nothing": 1}, OLD], URL)[0][0].text == "Сайт"
    assert lb.labels([{"preset": "gone"}]) == []


@pytest.mark.parametrize("lang", [code for code in LANGS if code != BASE])
def test_the_label_comes_in_the_language_of_the_client(lang: str) -> None:
    """Every ready button has a shipped translation: its own text is the Russian one only for ru."""
    for preset in lb.PRESETS.values():
        (row,) = lb.rows([{"preset": preset.key}], URL, lang)
        shipped = catalog(lang)
        assert row[0].text in {
            shipped["buttons"].get(preset.label),
            shipped["messages"].get(preset.label),
        }
        assert row[0].text != preset.label or lang == "ru"


def test_labels_in_english_and_in_russian() -> None:
    assert lb.rows([{"preset": "videos"}], URL, "en")[0][0].text == "🎬 Buy videos"
    assert lb.rows([{"preset": "play"}], URL, "en")[0][0].text == "🎮 Play"
    assert lb.rows([{"preset": "videos"}], URL, "ru")[0][0].text == "🎬 Купить видео"
    assert lb.rows([{"preset": "videos"}], URL, None)[0][0].text == "🎬 Купить видео"


def test_an_unknown_language_shows_the_russian_label() -> None:
    assert lb.rows([{"preset": "videos"}], URL, "xx")[0][0].text == "🎬 Купить видео"
    assert lb.rows([{"preset": "videos"}], URL, "tr")[0][0].text != "🎬 Купить видео"


def test_own_links_are_the_same_for_everyone() -> None:
    for lang in ("ru", "en", None):
        assert lb.rows([OLD], URL, lang) == [[BtnSpec("Сайт", url="https://example.com")]]


def test_toggle_adds_a_ready_button_and_a_second_tap_removes_it() -> None:
    chosen = lb.toggle([OLD], "videos")
    assert chosen == [OLD, {"preset": "videos"}]
    assert lb.toggle(chosen, "videos") == [OLD]


def test_toggle_removes_an_own_link_by_its_number_and_refuses_the_unknown() -> None:
    other = {"text": "Канал", "url": "https://t.me/channel"}
    assert lb.toggle([OLD, {"preset": "play"}, other], "x1") == [OLD, {"preset": "play"}]
    with pytest.raises(Notice):
        lb.toggle([OLD], "x5")
    with pytest.raises(Notice):
        lb.toggle([OLD], "nothing")


def test_own_links_are_added_to_the_chosen_buttons() -> None:
    rows = parse_link_buttons("Скидка | https://example.com/sale\nКанал | https://t.me/channel")
    assert lb.with_links([{"preset": "play"}], rows) == [
        {"preset": "play"},
        {"text": "Скидка", "url": "https://example.com/sale"},
        {"text": "Канал", "url": "https://t.me/channel"},
    ]


def test_a_keyboard_is_built_once_per_language() -> None:
    keyboard = lb.per_language([{"preset": "videos"}], URL)
    assert keyboard("en") is keyboard("en")
    first, second = keyboard("en"), keyboard("de")
    assert first is not None and second is not None
    assert first.inline_keyboard[0][0].text != second.inline_keyboard[0][0].text


def test_only_buttons_that_call_the_bot_need_the_message_to_stay() -> None:
    assert lb.has_callback(lb.markup([{"preset": "videos"}], URL))
    assert not lb.has_callback(lb.markup([{"preset": "play"}, OLD], URL))
    assert not lb.has_callback(None)
