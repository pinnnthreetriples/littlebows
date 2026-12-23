"""«🎞 Пробники» in the Mini App's editor: /api/admin/samples*.

Only admins get here (api_guard). A video or a cover is not uploaded from the page: «Добавить
пробник», «Заменить видео» and «Обложка» set a wait (services/sample_intake.py) and the bot asks
for the file in the chat. Every change answers with the whole list as the admin sees it."""

import logging
import time

from aiogram.exceptions import TelegramAPIError
from aiogram.types import InlineKeyboardButton, InlineKeyboardMarkup
from aiohttp import web

from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.services import admin_journal, sample_files, sample_intake
from shop_bot.services.errors import Notice
from shop_bot.services.samples import clean_text, clean_title, move, sample_of, set_texts
from shop_bot.webapp.admin_api import BAD, ID_DIGITS, MOVES, _id, _known
from shop_bot.webapp.api import body_of
from shop_bot.webapp.keys import BOT, CONFIG, MAKER, UOW, USER_ID
from shop_bot.webapp.samples_api import list_json

logger = logging.getLogger(__name__)
CANCEL = AdmCb(section="samples", action="cancel").pack()


async def _answer(request: web.Request) -> web.Response:
    await request[UOW].flush()
    return web.json_response(await list_json(request))


async def wait_file(request: web.Request) -> web.Response:
    """The bot waits for the admin's file: a new sample, its video or its cover."""
    uow, body, user_id = request[UOW], await body_of(request), request[USER_ID]
    _known(body, "kind", "id")
    kind = body.get("kind")
    if kind not in sample_intake.KINDS or (kind != "new") != ("id" in body):
        raise Notice(BAD)
    title = (await sample_of(uow, _int_id(body["id"]))).title if kind != "new" else ""
    sample_id = _int_id(body["id"]) if kind != "new" else 0
    await sample_intake.set_wait(uow, user_id, kind, sample_id, time.time())
    await uow.commit()  # the file may come before Telegram confirms the request for it
    cancel = InlineKeyboardButton(text="Отмена", callback_data=CANCEL)
    try:
        await request.app[BOT].send_message(
            user_id,
            sample_intake.prompt(kind, title),
            reply_markup=InlineKeyboardMarkup(inline_keyboard=[[cancel]]),
        )
    except TelegramAPIError as error:  # the wait is set anyway: the page tells what to do
        logger.warning("The bot could not ask admin %s for a sample file: %s", user_id, error)
    return web.json_response({"ok": True})


def _int_id(value: object) -> int:
    if isinstance(value, bool) or not isinstance(value, int) or not 0 < value < 10**ID_DIGITS:
        raise Notice(BAD)
    return value


async def patch_sample(request: web.Request) -> web.Response:
    uow, body = request[UOW], await body_of(request)
    sample = await sample_of(uow, _id(request, "sample_id"))
    _known(body, "title", "description", "visible")
    title = clean_title(body["title"]) if "title" in body else None
    text = clean_text(body["description"]) if "description" in body else None
    if "visible" in body and not isinstance(body["visible"], bool):
        raise Notice(BAD)
    set_texts(uow, (request.app[MAKER], request.app[CONFIG]), sample, title, text)
    if "visible" in body:
        before, after = ("виден" if on else "скрыт" for on in (sample.visible, body["visible"]))
        target = f"«{sample.title}»"
        admin_journal.changed(uow, uow.actor, "sample_edit", target, before, after)
        sample.visible = body["visible"]
    return await _answer(request)


async def move_sample(request: web.Request) -> web.Response:
    uow, body = request[UOW], await body_of(request)
    sample = await sample_of(uow, _id(request, "sample_id"))
    _known(body, "direction")
    if body["direction"] not in MOVES:
        raise Notice(BAD)
    await move(uow, sample, MOVES[body["direction"]])
    return await _answer(request)


async def delete_sample(request: web.Request) -> web.Response:
    """The sample and, once that is saved, its files."""
    uow = request[UOW]
    sample = await sample_of(uow, _id(request, "sample_id"))
    names = (sample.video_path, sample.cover_path)
    admin_journal.note(uow, uow.actor, "sample_delete", f"«{sample.title}»")
    await uow.samples.delete(sample)
    root = request.app[CONFIG].samples_dir
    uow.after_commit(lambda: sample_files.remove(root, *names))
    return await _answer(request)


def add_routes(app: web.Application) -> None:
    router = app.router
    router.add_post("/api/admin/samples/wait", wait_file)
    router.add_patch("/api/admin/samples/{sample_id}", patch_sample)
    router.add_post("/api/admin/samples/{sample_id}/move", move_sample)
    router.add_delete("/api/admin/samples/{sample_id}", delete_sample)
