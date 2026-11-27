import discord

from shop_bot.discord_ui.layout import DButton, DScreen
from shop_bot.discord_ui.view import to_view


async def test_buttons_rows_styles_and_urls() -> None:
    screen = DScreen(
        "x",
        [
            [DButton("A", "a", None, "primary", "🔥"), DButton("B", "b", None, "danger")],
            [DButton("C", "c", None, "weird"), DButton("L", None, "https://x.y", "link")],
        ],
    )
    view = to_view(screen)
    items = [i for i in view.children if isinstance(i, discord.ui.Button)]
    assert [(i.label, i.row) for i in items] == [("A", 0), ("B", 0), ("C", 1), ("L", 1)]
    assert [i.style for i in items] == [
        discord.ButtonStyle.primary,
        discord.ButtonStyle.danger,
        discord.ButtonStyle.secondary,
        discord.ButtonStyle.link,
    ]
    assert [i.custom_id for i in items[:3]] == ["a", "b", "c"]
    assert items[3].url == "https://x.y"
    assert str(items[0].emoji) == "🔥"


async def test_view_is_a_finished_carrier_so_discordpy_never_stores_it() -> None:
    view = to_view(DScreen("x", [[DButton("A", "a", None, "primary")]]))
    assert view.is_finished()
    assert view.to_components()[0]["components"][0]["custom_id"] == "a"
