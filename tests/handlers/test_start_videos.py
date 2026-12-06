"""/start videos, the link of the Mini App's «Купить видео −50%»: the regular videos at once,
where the newbie's discount applies; who has no language yet picks it first, as on /start."""

from tests.handlers.harness import Chatter


async def test_the_link_opens_the_regular_videos(client: Chatter) -> None:
    await client.say("/start")
    plain = client.text()
    await client.say("/start videos")
    assert client.text().startswith("🎬 Купить видео") and client.text() != plain


async def test_a_new_user_picks_the_language_first(client: Chatter) -> None:
    client.auto_lang = None
    await client.say("/start videos")
    first = client.text()
    await client.say("/start")
    assert first == client.text() and "Купить видео" not in first
