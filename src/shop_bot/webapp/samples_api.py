"""«🎞 Пробники» for the player: GET /api/samples and the files at /media/samples/….

A `<video>` or `<img>` sends no Authorization header, so the list gives every file an address
signed for the asking user (webapp/signed.py, valid MEDIA_TTL). The file answer checks it again:
a forged or expired address, a blocked user, an unknown file, or a hidden sample asked by
someone who is no admin answers 404. aiohttp's FileResponse answers `Range` requests (206), which
seeking and iOS need. The server keeps no access log, so the addresses are not written anywhere."""

from aiogram.exceptions import TelegramAPIError
from aiohttp import web

from shop_bot.db.models.samples import Sample
from shop_bot.repos.uow import Uow
from shop_bot.services import admins, sample_files
from shop_bot.services.games.new_game import games_url
from shop_bot.services.i18n import current
from shop_bot.services.newbie_offer import START
from shop_bot.services.samples import samples_json
from shop_bot.webapp import signed
from shop_bot.webapp.admin_api import ID_DIGITS
from shop_bot.webapp.keys import BOT, CONFIG, IS_ADMIN, MAKER, UOW, USER_ID

MEDIA = "/media/samples/"
MEDIA_TTL = 3 * 3600  # a page left open longer asks for the list again
PURPOSE = b"sample-media:"


def file_url(token: str, user_id: int):
    address = signed.sign(PURPOSE, token, user_id, MEDIA_TTL)
    return lambda sample, name: f"{MEDIA}{address}/{sample.id}/{name}"


async def list_json(request: web.Request) -> dict:
    """The samples the asking user may watch, with signed file addresses."""
    token = request.app[CONFIG].bot_token.get_secret_value()
    url = file_url(token, request[USER_ID])
    return {"samples": await samples_json(request[UOW], url, request[IS_ADMIN])}


async def _buy_url(request: web.Request) -> str:
    """«Купить видео»: t.me/<bot>?start=videos opens the regular videos in the bot."""
    try:
        name = (await request.app[BOT].me()).username or ""
    except (TelegramAPIError, OSError):
        return ""
    return f"https://t.me/{name}?start={START}" if name else ""


async def get_samples(request: web.Request) -> web.Response:
    """The page opens on its own, without the game's state, so the answer also says the player's
    language, whether an admin asks and whether there is a game to go back to."""
    admin, url = request[IS_ADMIN], request.app[CONFIG].webapp_url
    body = {
        **await list_json(request),
        "buy_url": await _buy_url(request),
        "lang": current(),
        "admin": admin,
        "game": bool(await games_url(request[UOW], url, admin)),
    }
    return web.json_response(body)


async def _may_watch(uow: Uow, request: web.Request, user_id: int, sample: Sample) -> bool:
    is_admin = await admins.is_admin(uow, request.app[CONFIG], user_id)
    user = await uow.users.get(user_id)
    if user is None or user.blocked or (user.banned and not is_admin):
        return False
    return sample.visible or is_admin


async def media(request: web.Request) -> web.StreamResponse:
    app, name = request.app, request.match_info["name"]
    user_id = signed.verify(
        PURPOSE, app[CONFIG].bot_token.get_secret_value(), request.match_info["signed"]
    )
    if user_id is None:
        raise web.HTTPNotFound
    raw = request.match_info["sample_id"]
    if not (raw.isascii() and raw.isdigit()) or len(raw) > ID_DIGITS:
        raise web.HTTPNotFound
    sample_id = int(raw)
    async with app[MAKER]() as session:
        uow = Uow(session)
        sample = await uow.samples.get(sample_id)
        if sample is None or name not in (sample.video_path, sample.cover_path):
            raise web.HTTPNotFound
        if not await _may_watch(uow, request, user_id, sample):
            raise web.HTTPNotFound
    path = sample_files.path_of(app[CONFIG].samples_dir, name)
    if path is None:
        raise web.HTTPNotFound
    return web.FileResponse(path)


def add_routes(app: web.Application) -> None:
    app.router.add_get("/api/samples", get_samples)
    app.router.add_get(MEDIA + "{signed}/{sample_id}/{name}", media)
