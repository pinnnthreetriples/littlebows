from collections.abc import Iterator

import pytest

from shop_bot.discord_ui.ctx import Ctx
from shop_bot.discord_ui.reply import ModalInput, ModalSpec, Notice, Reply
from shop_bot.discord_ui.screens import SOON, lang_of, modal_for, screen_for
from shop_bot.discord_ui.views import DMODALS, DVIEWS, dmodal, dview
from shop_bot.keyboards.callbacks import LangCb
from shop_bot.repos.uow import Uow
from shop_bot.services.i18n import current, t, using
from shop_bot.services.render import Rendered


@pytest.fixture(autouse=True)
def clean_registry() -> Iterator[None]:
    views, modals = dict(DVIEWS), dict(DMODALS)
    yield
    DVIEWS.clear()
    DVIEWS.update(views)
    DMODALS.clear()
    DMODALS.update(modals)


async def make_user(uow: Uow, lang: str | None = "ru", locale: str | None = "en-US"):
    user, _ = await uow.discord_users.touch(7, "ann", "Ann", locale)
    user.lang = lang
    return user


def callbacks(rendered: Rendered) -> list[str]:
    return [b.callback for row in rendered.rows for b in row if b.callback]


async def test_registered_sys_view_gets_the_context(uow: Uow) -> None:
    seen: list[Ctx] = []

    @dview("probe", "probe_alias")
    async def probe(ctx: Ctx) -> Reply:
        seen.append(ctx)
        return Notice(f"{ctx.arg}:{ctx.lang}:{current()}")

    user = await make_user(uow, "de", "en-US")
    assert await screen_for(uow, ("sys", "probe", 5), user) == Notice("5:de:de")
    assert await screen_for(uow, ("sys", "probe_alias", 1), user) == Notice("1:de:de")
    ctx = seen[0]
    assert (ctx.uow, ctx.user, ctx.locale, ctx.config) == (uow, user, "en-US", None)


async def test_nav_key_also_goes_to_the_registry(uow: Uow) -> None:
    @dview("probe")
    async def probe(ctx: Ctx) -> Reply:
        return Notice("hit")

    assert await screen_for(uow, ("nav", "probe", 0), await make_user(uow)) == Notice("hit")


async def test_unregistered_sys_is_soon_and_unregistered_nav_is_a_screen(uow: Uow) -> None:
    user = await make_user(uow, "en")
    with using("en"):
        assert await screen_for(uow, ("sys", "nope", 0), user) == Notice(t(SOON))
    reply = await screen_for(uow, ("nav", "main", 0), user)
    assert isinstance(reply, Rendered)


async def test_language_sys_button_opens_the_picker(uow: Uow) -> None:
    reply = await screen_for(uow, ("sys", "language", 0), await make_user(uow, "en"))
    assert isinstance(reply, Rendered)
    assert LangCb(code="de").pack() in callbacks(reply)


async def test_retired_support_button_opens_support_or_says_gone(uow: Uow) -> None:
    user = await make_user(uow, "en")
    reply = await screen_for(uow, ("sys", "support_write", 0), user)
    has_support = await uow.screens.get("support") is not None
    assert isinstance(reply, Rendered if has_support else Notice)


async def test_first_click_shows_the_picker_and_remembers_the_screen(uow: Uow) -> None:
    user = await make_user(uow, None, "de-DE")
    reply = await screen_for(uow, ("sys", "probe", 3), user)
    assert isinstance(reply, Rendered)
    assert "lp:de:sys:probe:3" in callbacks(reply)
    assert user.lang is None  # nothing is saved until he picks


async def test_picking_after_the_first_click_opens_the_wanted_screen(uow: Uow) -> None:
    @dview("probe")
    async def probe(ctx: Ctx) -> Reply:
        return Notice(f"{ctx.arg}:{ctx.lang}")

    user = await make_user(uow, None, "ru")
    reply = await screen_for(uow, ("lang", "de|sys|probe", 3), user)
    assert reply == Notice("3:de")
    assert user.lang == "de" and lang_of(user) == "de"
    saved = await uow.discord_users.get(7)
    assert saved is not None and saved.lang == "de"


async def test_pending_pick_with_a_bad_target_falls_back_to_main(uow: Uow) -> None:
    user = await make_user(uow, None)
    reply = await screen_for(uow, ("lang", "en|lang|x", 0), user)
    assert isinstance(reply, Rendered) and user.lang == "en"
    assert isinstance(await screen_for(uow, ("lang", "xx|nav|main", 0), user), Notice)
    assert user.lang == "en"


async def test_language_screen_itself_does_not_loop_on_first_contact(uow: Uow) -> None:
    user = await make_user(uow, None)
    reply = await screen_for(uow, ("nav", "language", 0), user)
    assert isinstance(reply, Rendered)
    assert LangCb(code="en").pack() in callbacks(reply)


async def test_modal_handler_gets_ctx_and_values(uow: Uow) -> None:
    @dmodal("echo")
    async def echo(ctx: Ctx, values: dict[str, str]) -> Reply:
        return Notice(f"{ctx.arg}|{ctx.lang}|{values}")

    user = await make_user(uow, "fr")
    assert await modal_for(uow, user, "echo", 4, {"a": "x"}) == Notice("4|fr|{'a': 'x'}")
    gone = await modal_for(uow, user, "nope", 0, {})
    assert isinstance(gone, Notice)


def test_modal_spec_limits_and_custom_id() -> None:
    field = ModalInput("a", "A")
    spec = ModalSpec("T", "name", (field,), arg=9)
    assert spec.custom_id == "m:name:9"
    with pytest.raises(ValueError, match="1..5"):
        ModalSpec("T", "n", ())
    with pytest.raises(ValueError, match="1..5"):
        ModalSpec("T", "n", (field,) * 6)
