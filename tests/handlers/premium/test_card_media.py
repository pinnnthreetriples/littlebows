"""The card of an offer carries the offer's own picture, GIF or video: how it is sent, with a
spoiler when sold out, the text above the media, and the screen's own media."""

import pytest
from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.content import Screen
from tests.handlers.harness import Chatter
from tests.handlers.premium.helpers import edit_offer, open_premium
from tests.unit.premium_shop import hold, invoice, offer, pay

KINDS = [("photo", "SendPhoto"), ("animation", "SendAnimation"), ("video", "SendVideo")]
MEDIA_CALLS = {"SendPhoto", "SendAnimation", "SendVideo"}


def _media_calls(client: Chatter) -> list:
    return [c for c in client.session.calls if type(c).__name__ in MEDIA_CALLS]


@pytest.mark.parametrize(("kind", "method"), KINDS)
async def test_each_kind_of_teaser_is_sent_with_its_own_method_and_the_card_as_caption(
    client: Chatter, sessionmaker: async_sessionmaker, kind: str, method: str
) -> None:
    offer_id = await offer(sessionmaker, number=1, stock=4)
    await edit_offer(sessionmaker, offer_id, media_kind=kind, media_file_id="TEASER")
    await open_premium(client)
    (call,) = _media_calls(client)
    assert type(call).__name__ == method
    assert getattr(call, kind) == "TEASER"
    assert call.caption.startswith("Эксклюзив 1\n⭐ 160 · 💲 $2\nОсталось 4 из 4")
    assert call.has_spoiler is None and call.show_caption_above_media is None
    assert [b.text for row in call.reply_markup.inline_keyboard for b in row] == [
        "💎 Купить",
        "Назад",
    ]


@pytest.mark.parametrize(("kind", "method"), KINDS)
async def test_the_owners_spoiler_and_text_above_are_passed_to_telegram(
    client: Chatter, sessionmaker: async_sessionmaker, kind: str, method: str
) -> None:
    offer_id = await offer(sessionmaker, number=1)
    await edit_offer(
        sessionmaker,
        offer_id,
        media_kind=kind,
        media_file_id="TEASER",
        media_spoiler=True,
        media_caption_above=True,
    )
    await open_premium(client)
    (call,) = _media_calls(client)
    assert type(call).__name__ == method
    assert call.has_spoiler is True and call.show_caption_above_media is True


async def test_a_sold_out_card_hides_its_media_under_a_spoiler(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    offer_id = await offer(sessionmaker, number=1, stock=1)
    await edit_offer(sessionmaker, offer_id, media_kind="video", media_file_id="TEASER")
    number = await invoice(sessionmaker, 555, offer_id)
    assert await hold(sessionmaker, number) is None
    assert await pay(sessionmaker, number) is not None
    await open_premium(client)
    (call,) = _media_calls(client)
    assert call.has_spoiler is True and "🔥 Распродано." in call.caption


async def _screen_media(maker: async_sessionmaker, file_id: str, kind: str) -> None:
    async with maker() as session:
        screen = await session.scalar(select(Screen).where(Screen.key == "premium_card"))
        assert screen is not None
        screen.photo_file_id, screen.media_kind = file_id, kind
        await session.commit()


async def test_an_offer_without_media_shows_the_screens_own_media_and_its_own_wins(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    offer_id = await offer(sessionmaker, number=1)
    await _screen_media(sessionmaker, "SCREEN", "animation")
    await open_premium(client)
    (call,) = _media_calls(client)
    assert type(call).__name__ == "SendAnimation" and call.animation == "SCREEN"
    await edit_offer(sessionmaker, offer_id, media_kind="photo", media_file_id="TEASER")
    await client.say("/start")
    await client.tap("🎬 Купить видео")
    await client.press("Премиум видео")
    assert _media_calls(client)[-1].photo == "TEASER"


async def test_a_card_without_any_media_is_a_plain_text_message(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await offer(sessionmaker, number=1)
    await open_premium(client)
    assert _media_calls(client) == [] and client.text().startswith("Эксклюзив 1")
