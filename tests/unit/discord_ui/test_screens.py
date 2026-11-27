from shop_bot.discord_ui.layout import parse_custom_id
from shop_bot.discord_ui.screens import (
    GONE,
    SOON,
    Notice,
    lang_of,
    refusal,
    screen_for,
    start_screen,
)
from shop_bot.keyboards.callbacks import LangCb, NavCb
from shop_bot.repos.uow import Uow
from shop_bot.services.i18n import LANGS, t, using
from shop_bot.services.render import Rendered
from shop_bot.services.screens import compose


async def make_user(uow: Uow, lang: str | None = None, locale: str | None = None):
    user, _ = await uow.discord_users.touch(7, "ann", "Ann", locale)
    user.lang = lang
    return user


def callbacks(rendered: Rendered) -> list[str]:
    return [b.callback for row in rendered.rows for b in row if b.callback]


async def test_main_keeps_its_buttons(uow: Uow) -> None:
    user = await make_user(uow, "ru")
    reply = await screen_for(uow, ("nav", "main", 0), user)
    assert isinstance(reply, Rendered)
    with using("ru"):
        expected = await compose(uow, "main")
    assert callbacks(reply) == callbacks(expected) != []


async def test_language_screen_lists_every_language(uow: Uow) -> None:
    user = await make_user(uow, "en")
    reply = await screen_for(uow, ("nav", "language", 0), user)
    assert isinstance(reply, Rendered)
    codes = {LangCb(code=c).pack() for c in LANGS}
    flag_rows = [row for row in reply.rows if row and row[0].callback in codes]
    flags = [b for row in flag_rows for b in row]
    assert len(flags) == len(LANGS)
    assert all(len(row) <= 2 for row in flag_rows)
    marked = [b for b in flags if b.style == "success"]
    assert [b.callback for b in marked] == [LangCb(code="en").pack()]


async def test_other_screen_is_composed_and_unknown_is_a_notice(uow: Uow) -> None:
    user = await make_user(uow, "ru")
    assert isinstance(await screen_for(uow, ("nav", "language", 0), user), Rendered)
    gone = await screen_for(uow, ("nav", "no_such_screen", 0), user)
    with using("ru"):
        assert gone == Notice(t(GONE))


async def test_language_pick_persists_and_rerenders(sessionmaker, uow: Uow) -> None:
    user = await make_user(uow, None, "ru")
    reply = await screen_for(uow, ("lang", "en", 0), user)
    await uow.commit()
    assert isinstance(reply, Rendered)
    with using("en"):
        expected = await compose(uow, "main")
    assert reply.text == expected.text
    async with sessionmaker() as session:
        saved = await Uow(session).discord_users.get(7)
    assert saved is not None and saved.lang == "en"


async def test_unknown_language_is_a_notice(uow: Uow) -> None:
    user = await make_user(uow, "ru")
    reply = await screen_for(uow, ("lang", "xx", 0), user)
    assert isinstance(reply, Notice)
    assert user.lang == "ru"


async def test_sys_action_is_a_translated_notice(uow: Uow) -> None:
    user = await make_user(uow, "ru")
    assert await screen_for(uow, ("sys", "anything", 0), user) == Notice(SOON)
    user.lang = "en"
    reply = await screen_for(uow, ("sys", "anything", 0), user)
    with using("en"):
        assert reply == Notice(t(SOON))


async def test_start_asks_language_first_then_shows_main(uow: Uow) -> None:
    user = await make_user(uow, None, "de-DE")
    first = await start_screen(uow, user)
    assert LangCb(code="de").pack() in callbacks(first)
    user.lang = "de"
    main = await start_screen(uow, user)
    assert LangCb(code="de").pack() not in callbacks(main)


async def test_lang_of_prefers_choice_then_client_locale(uow: Uow) -> None:
    assert lang_of(await make_user(uow, "fr", "de")) == "fr"
    assert lang_of(await make_user(uow, None, "de-DE")) == "de"
    assert lang_of(await make_user(uow, None, None)) == "en"


async def test_refusal_is_text(uow: Uow) -> None:
    assert refusal(await make_user(uow, "en"))


def test_nav_custom_id_round_trip() -> None:
    assert parse_custom_id(NavCb(key="main").pack()) == ("nav", "main", 0)
