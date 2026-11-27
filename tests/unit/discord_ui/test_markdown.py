from aiogram.types import MessageEntity

from shop_bot.discord_ui.markdown import fit, to_markdown


def ent(kind: str, offset: int, length: int, **extra: str) -> MessageEntity:
    return MessageEntity(type=kind, offset=offset, length=length, **extra)


def test_plain_text_unchanged() -> None:
    assert to_markdown("hello world", []) == "hello world"


def test_inline_entities() -> None:
    cases = {
        "bold": "**ab**",
        "italic": "*ab*",
        "underline": "__ab__",
        "strikethrough": "~~ab~~",
        "spoiler": "||ab||",
        "code": "`ab`",
    }
    for kind, expected in cases.items():
        assert to_markdown("ab", [ent(kind, 0, 2)]) == expected


def test_pre_with_and_without_language() -> None:
    assert to_markdown("x = 1", [ent("pre", 0, 5, language="python")]) == "```python\nx = 1\n```"
    assert to_markdown("x", [ent("pre", 0, 1)]) == "```\nx\n```"


def test_code_is_not_escaped() -> None:
    assert to_markdown("a_b*c", [ent("code", 0, 5)]) == "`a_b*c`"
    assert to_markdown("a_b", [ent("pre", 0, 3)]) == "```\na_b\n```"


def test_plain_text_is_escaped() -> None:
    assert to_markdown("a_b *c* ~d~ |e| `f` > g \\", []) == (
        "a\\_b \\*c\\* \\~d\\~ \\|e\\| \\`f\\` \\> g \\\\"
    )


def test_text_link_and_url() -> None:
    assert to_markdown("go here", [ent("text_link", 3, 4, url="https://x.io/a_b")]) == (
        "go [here](https://x.io/a_b)"
    )
    assert to_markdown("https://x.io/a_b", [ent("url", 0, 16)]) == "https://x.io/a_b"


def test_text_link_without_url_is_plain() -> None:
    assert to_markdown("go", [ent("text_link", 0, 2)]) == "go"


def test_blockquote_prefixes_each_line() -> None:
    assert to_markdown("a\nb", [ent("blockquote", 0, 3)]) == "> a\n> b"
    assert to_markdown("a\nb", [ent("expandable_blockquote", 0, 3)]) == "> a\n> b"


def test_blockquote_in_the_middle_starts_a_line() -> None:
    assert to_markdown("hi q", [ent("blockquote", 3, 1)]) == "hi \n> q"
    assert to_markdown("hi\nq", [ent("blockquote", 3, 1)]) == "hi\n> q"


def test_custom_emoji_and_mentions_stay_plain() -> None:
    assert to_markdown("🔥 x", [ent("custom_emoji", 0, 2, custom_emoji_id="1")]) == "🔥 x"
    assert to_markdown("@bob #tag", [ent("mention", 0, 4), ent("hashtag", 5, 4)]) == "@bob #tag"


def test_utf16_offsets_after_emoji() -> None:
    # the emoji is two UTF-16 units, so "ab" starts at offset 3
    assert to_markdown("😀 ab", [ent("bold", 3, 2)]) == "😀 **ab**"


def test_boundary_inside_surrogate_pair_is_ignored() -> None:
    assert to_markdown("😀ab", [ent("bold", 1, 2)]) == "😀ab"


def test_out_of_range_and_empty_entities_ignored() -> None:
    assert to_markdown("ab", [ent("bold", 5, 2), ent("bold", 0, 0)]) == "ab"


def test_nesting() -> None:
    assert to_markdown("abc", [ent("bold", 0, 3), ent("italic", 1, 1)]) == "**a*b*c**"


def test_overlap_is_clipped_not_crashing() -> None:
    assert to_markdown("abcd", [ent("bold", 0, 3), ent("italic", 2, 2)]) == "**ab*c***d"


def test_whitespace_moves_outside_markers() -> None:
    assert to_markdown("a b c", [ent("bold", 1, 3)]) == "a **b** c"


def test_blank_entity_leaves_text() -> None:
    assert to_markdown("a  b", [ent("bold", 1, 2)]) == "a  b"


def test_fit_short_text_untouched() -> None:
    assert fit("abc", 3) == "abc"


def test_fit_truncates_with_ellipsis() -> None:
    assert fit("a" * 50, 10) == "a" * 9 + "…"
    assert len(fit("a" * 3000)) == 2000


def test_fit_closes_open_code_fence() -> None:
    cut = fit("```\n" + "a" * 100, 20)
    assert cut.endswith("\n```")
    assert len(cut) <= 20
