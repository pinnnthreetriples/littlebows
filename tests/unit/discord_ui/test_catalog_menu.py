"""Discord has no regular/premium chooser: the catalog stays as it was and nothing opens premium."""

import pytest

from shop_bot.discord_ui.reply import GONE, Notice
from shop_bot.discord_ui.screens import screen_for
from shop_bot.keyboards.callbacks import NavCb, SysCb
from shop_bot.repos.uow import Uow
from shop_bot.services.payables import pay_arg
from shop_bot.services.render import Rendered
from shop_bot.services.videos import KIND
from tests.unit.discord_ui.test_catalog import callbacks, labels, make_user, sell_videos

CHOOSER_TEXT = "Выберите, какое видео вы хотите."
HOME = NavCb(key="main").pack()


@pytest.mark.parametrize("name", ["videos", "videos_regular"])
async def test_both_names_open_the_catalog_not_the_chooser(uow: Uow, name: str) -> None:
    await sell_videos(uow)
    reply = await screen_for(uow, ("sys", name, 0), await make_user(uow))
    assert isinstance(reply, Rendered)
    assert reply.text.startswith("🎬 Купить видео\n\nВ нашем архиве")
    assert CHOOSER_TEXT not in reply.text
    assert "Обычное видео" not in labels(reply) and "Премиум видео" not in labels(reply)
    assert any("video_confirm" in c for c in callbacks(reply))


@pytest.mark.parametrize("stocked", [True, False])
async def test_back_goes_home_not_to_the_catalog_again(uow: Uow, stocked: bool) -> None:
    if stocked:
        await sell_videos(uow)
    reply = await screen_for(uow, ("sys", "videos", 0), await make_user(uow))
    assert isinstance(reply, Rendered)
    assert callbacks(reply)[-1] == HOME
    assert SysCb(name="videos").pack() not in callbacks(reply)


async def test_the_payment_back_opens_the_catalog(uow: Uow) -> None:
    await sell_videos(uow)
    arg = pay_arg(KIND, 1)
    reply = await screen_for(uow, ("sys", "pay_back", arg), await make_user(uow))
    assert isinstance(reply, Rendered)
    assert reply.text.startswith("🎬 Купить видео\n\nВ нашем архиве")
    assert callbacks(reply)[-1] == HOME


@pytest.mark.parametrize(
    "action",
    [
        ("sys", "videos_premium", 0),
        ("nav", "videos_premium", 0),
        ("nav", "premium_empty", 0),
        ("sys", "premium_empty", 0),
    ],
)
async def test_no_button_reaches_premium(uow: Uow, action: tuple[str, str, int]) -> None:
    reply = await screen_for(uow, action, await make_user(uow))
    assert isinstance(reply, Notice) and reply.text == GONE


async def test_the_main_menu_still_opens_the_catalog(uow: Uow) -> None:
    await sell_videos(uow)
    user = await make_user(uow)
    main = await screen_for(uow, ("nav", "main", 0), user)
    assert isinstance(main, Rendered)
    assert SysCb(name="videos").pack() in callbacks(main)
    assert SysCb(name="videos_premium").pack() not in callbacks(main)
