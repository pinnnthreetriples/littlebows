import json
from urllib.parse import parse_qs

from aiogram.client.session.aiohttp import AiohttpSession
from aiogram.methods import CopyMessage

from shop_bot.repos.uow import Uow
from shop_bot.services import video_delivery
from tests.unit.stars_fakes import OWNER
from tests.unit.video_delivery_fakes import FlakySession, bot_with, deliveries, queued


async def test_uncached_video_copy_does_not_expose_source_caption_or_buttons(sessionmaker):
    _, order_id = await queued(sessionmaker, count=1)
    session = FlakySession()
    async with sessionmaker() as db:
        await video_delivery.run(Uow(db), bot_with(session), order_id)

    assert len(session.attempted) == 1
    sent = session.attempted[0]
    assert isinstance(sent, CopyMessage)
    assert sent.chat_id == OWNER
    assert sent.from_chat_id == -1001234567890
    assert sent.caption == "🎬 Ваше видео" and sent.caption_entities == []
    assert sent.reply_markup is not None and sent.reply_markup.inline_keyboard == []
    assert sent.protect_content is True
    assert (await deliveries(sessionmaker))[0].status == "sent"

    # aiogram omits empty strings from HTTP form fields. An empty caption would keep the
    # channel's original caption even when the Python method object appeared sanitized.
    form = AiohttpSession().build_form_data(bot_with(session), sent)
    fields = parse_qs(form().decode())
    assert fields["caption"] == ["🎬 Ваше видео"]
    assert json.loads(fields["caption_entities"][0]) == []
    assert json.loads(fields["reply_markup"][0]) == {"inline_keyboard": []}
