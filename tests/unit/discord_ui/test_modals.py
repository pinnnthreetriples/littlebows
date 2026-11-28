import discord

from shop_bot.discord_ui.modals import parse_modal_id, submitted_values, to_modal
from shop_bot.discord_ui.reply import ModalInput, ModalSpec


async def test_modal_has_fields_with_limits_and_is_a_finished_carrier() -> None:
    spec = ModalSpec(
        "T" * 60,
        "ask",
        (
            ModalInput("a", "A" * 60, "hint", min_length=2, max_length=10),
            ModalInput("b", "B", paragraph=True, required=False, default="d"),
            ModalInput("c", "C", max_length=9999, min_length=99999),
        ),
        arg=3,
    )
    modal = to_modal(spec)
    assert modal.is_finished()  # discord.py never stores it
    data = modal.to_dict()
    assert data["custom_id"] == "m:ask:3" and len(data["title"]) == 45
    fields = [c for c in modal.children if isinstance(c, discord.ui.TextInput)]
    assert [f.custom_id for f in fields] == ["a", "b", "c"]
    assert "A" * 45 in str(data) and "A" * 46 not in str(data)
    assert (fields[0].min_length, fields[0].max_length, fields[0].placeholder) == (2, 10, "hint")
    assert fields[1].style is discord.TextStyle.paragraph and not fields[1].required
    assert fields[1].default == "d"
    assert fields[2].max_length == 4000 and fields[2].min_length == 4000


def test_modal_id_round_trip() -> None:
    assert parse_modal_id("m:ask:3") == ("ask", 3)
    assert parse_modal_id("m:a:b:-2") == ("a:b", -2)
    for bad in ("", "m:ask", "x:ask:3", "m:ask:x", "m::1"):
        assert parse_modal_id(bad) is None


def test_values_from_rows_and_labels() -> None:
    rows = {
        "components": [
            {"type": 1, "components": [{"type": 4, "custom_id": "a", "value": "one"}]},
            {"type": 18, "component": {"type": 4, "custom_id": "b", "value": ""}},
        ]
    }
    assert submitted_values(rows) == {"a": "one", "b": ""}
    assert submitted_values({}) == {}
