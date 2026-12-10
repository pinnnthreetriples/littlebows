"""What stands under a video the bot sends: the owner's screen `video_note` under a bought one,
the plain «🎬 Ваше видео» under a won or gifted one."""

from sqlalchemy import select

from shop_bot.db.models.content import Screen
from shop_bot.db.models.shop import Order, User
from shop_bot.repos.uow import Uow
from shop_bot.services import archive_video
from shop_bot.services.seed_video_note import KEY
from shop_bot.services.video_note import BOUGHT, is_bought, note
from shop_bot.services.videos import SOURCE
from tests.unit.test_archive_video import USER, _receipt
from tests.unit.video_delivery_fakes import FlakySession, bot_with
from tests.unit.video_note_expect import MANAGER, NOTE, buttons

PLAIN = "🎬 Ваше видео"


def test_bought_means_an_order_of_the_video_shop() -> None:
    assert BOUGHT == SOURCE
    assert is_bought(Order(source=SOURCE)) and not is_bought(Order(source="game"))
    assert not is_bought(None)


async def test_a_bought_video_asks_to_write_to_the_manager(uow: Uow) -> None:
    uow.add(User(id=USER))
    await uow.commit()
    bought = await note(uow, USER, True)
    assert bought.caption == NOTE and buttons(bought.markup) == [MANAGER]
    won = await note(uow, USER, False)
    assert won.caption == PLAIN and won.entities == [] and won.markup is None


async def test_the_owner_edits_the_line_and_the_buyer_reads_it_in_his_language(uow: Uow) -> None:
    uow.add(User(id=USER, lang="en"))
    screen = await uow.session.scalar(select(Screen).where(Screen.key == KEY))
    assert screen is not None
    await uow.commit()
    english = await note(uow, USER, True)
    assert english.caption.startswith("🎬 Your video") and "manager" in english.caption
    assert buttons(english.markup) == [("✉️ Write to the manager", MANAGER[1])]
    screen.text, screen.texts = "Свой текст", {}
    await uow.commit()
    assert (await note(uow, USER, True)).caption == "Свой текст"


async def test_without_the_screen_the_caption_is_plain(uow: Uow) -> None:
    uow.add(User(id=USER))
    screen = await uow.session.scalar(select(Screen).where(Screen.key == KEY))
    await uow.session.delete(screen)
    await uow.commit()
    bare = await note(uow, USER, True)
    assert bare.caption == PLAIN and bare.markup is None


async def test_a_won_video_opened_from_the_archive_keeps_the_plain_caption(uow: Uow) -> None:
    issue, _, order = await _receipt(uow, sent=True)
    order.source = "game"
    await uow.commit()
    session = FlakySession()
    await archive_video.send(uow, bot_with(session), USER, issue.id)
    (sent,) = session.calls
    assert sent.caption == PLAIN and buttons(sent.reply_markup) == []
