"""«🎬 №62 №379 …ещё 13»: the numbers of a line of the video statistics and their links."""

from shop_bot.handlers.admin.admin_lists import VIDEOS_SHOWN, numbered_links, person, video_refs
from shop_bot.repos.list_rows import Who

BASE = "https://t.me/bot?start="


def test_a_deleted_video_is_marked_and_has_no_link() -> None:
    text, entities = video_refs((0, 5), BASE)
    assert text == "🎬 🗑 удалено №5"
    assert [(e.offset, e.length, e.url) for e in entities] == [(14, 2, f"{BASE}vid_5")]


def test_only_the_shown_numbers_are_links_and_the_rest_is_counted() -> None:
    ids = tuple(range(1, VIDEOS_SHOWN + 14))
    text, entities = video_refs(ids, BASE)
    assert text == "🎬 №1 №2 №3 №4 №5 …ещё 13" and len(entities) == VIDEOS_SHOWN


def test_the_offsets_count_utf16_units_after_emoji_and_earlier_lines() -> None:
    first = video_refs((7,), BASE)
    second = video_refs((8,), BASE)
    text, entities = numbered_links([first, second], 0)
    data = text.encode("utf-16-le")
    shown = [data[e.offset * 2 : (e.offset + e.length) * 2].decode("utf-16-le") for e in entities]
    assert text == "1. 🎬 №7\n2. 🎬 №8" and shown == ["№7", "№8"]


def test_a_name_is_the_username_then_the_profile_name_then_a_dash_and_never_the_id() -> None:
    assert person(Who(1, "ivan_k", "Иван")) == "@ivan_k"
    assert person(Who(1, None, "  Иван \n Петров ")) == "Иван Петров"
    assert person(Who(1, None, "")) == "—" and person(Who(1)) == "—"
    assert "1" not in person(Who(1, None, None))
