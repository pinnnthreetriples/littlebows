"""The owner's video preview editor API: /api/admin/peeks* and /media/peek-src/*.

Only admins get here: api_guard checks `/api/admin/*`, and `/media/peek-src/*` checks an HMAC
signature bound to `link_id` (`PURPOSE + "<link_id>:"`) plus live `admins.is_admin`, not-blocked,
and active-video checks on every request.
"""

from pathlib import Path

from aiohttp import web

from shop_bot.db.models.video_peek import VideoPeek
from shop_bot.repos.uow import Uow
from shop_bot.repos.video_peek import FILTERS
from shop_bot.services import admins, peek_cut, peek_studio
from shop_bot.services.errors import Notice
from shop_bot.services.games.peek import file_of
from shop_bot.webapp import signed
from shop_bot.webapp.admin_api import BAD, ID_DIGITS, _id, _known
from shop_bot.webapp.api import body_of
from shop_bot.webapp.keys import BOT, CONFIG, MAKER, UOW, USER_ID

MEDIA = "/media/peek-src/"
MEDIA_TTL = 1800
PURPOSE = b"peek-src:"
KINDS = ("video.mp4", "strip.jpg", "peek.webp")
CONTENT_TYPES = {
    "video.mp4": "video/mp4",
    "strip.jpg": "image/jpeg",
    "peek.webp": "image/webp",
}


def _purpose(link_id: int) -> bytes:
    return PURPOSE + f"{link_id}:".encode()


def _media_url(token: str, user_id: int, link_id: int, kind: str, version: str = "") -> str:
    sig = signed.sign(_purpose(link_id), token, user_id, MEDIA_TTL)
    base = f"{MEDIA}{sig}/{link_id}/{kind}"
    return f"{base}?v={version}" if version else base


async def _link_of(uow: Uow, link_id: int):
    link = await uow.videos.get(link_id)
    if link is None or not link.active:
        raise Notice("Видео не найдено в архиве.")
    return link


def _urls(
    request: web.Request,
    link_id: int,
    prep: peek_studio.Prepared | None,
    row: VideoPeek | None,
) -> tuple[str | None, str | None, str | None]:
    token = request.app[CONFIG].bot_token.get_secret_value()
    uid = request[USER_ID]
    vurl = _media_url(token, uid, link_id, "video.mp4") if prep and prep.video_path else None
    surl = _media_url(token, uid, link_id, "strip.jpg") if prep and prep.strip_path else None
    purl = (
        _media_url(token, uid, link_id, "peek.webp", row.token[:8])
        if row and row.state == "ready" and row.token
        else None
    )
    return vurl, surl, purl


async def list_peeks(request: web.Request) -> web.Response:
    kind = request.query.get("filter", "all")
    if kind not in FILTERS:
        raise Notice(BAD)
    uow = request[UOW]
    return web.json_response(
        {
            "filter": kind,
            "ids": await uow.peeks.editor_ids(kind),
            "counts": await uow.peeks.editor_counts(),
            "limits": {
                "max_clips": peek_cut.MAX_CLIPS,
                "min_clip": peek_cut.MIN_CLIP,
                "min_total": peek_cut.MIN_TOTAL,
                "max_total": peek_cut.MAX_TOTAL,
                "blur_min": peek_cut.BLUR_MIN,
                "blur_max": peek_cut.BLUR_MAX,
                "blur_default": peek_cut.BLUR,
                "fps": peek_cut.FPS,
            },
        }
    )


async def get_peek(request: web.Request) -> web.Response:
    uow, link_id = request[UOW], _id(request, "link_id")
    link = await _link_of(uow, link_id)
    row = await uow.peeks.get(link.id)
    prep = await peek_studio.prepare_video(request.app[BOT], request.app[CONFIG], link, row)
    vurl, surl, purl = _urls(request, link.id, prep, row)
    return web.json_response(peek_studio.item_json(link, row, prep, vurl, surl, purl))


async def cut_peek(request: web.Request) -> web.Response:
    uow, body = request[UOW], await body_of(request)
    _known(body, "clips", "blur")
    if "clips" not in body:
        raise Notice(BAD)
    link = await _link_of(uow, _id(request, "link_id"))
    blur = body.get("blur", peek_cut.BLUR)
    row, prep = await peek_studio.save_cut(
        uow, request.app[BOT], request.app[CONFIG], link, body["clips"], blur
    )
    vurl, surl, purl = _urls(request, link.id, prep, row)
    return web.json_response(
        peek_studio.item_json(link, row, prep, vurl, surl, purl)
        | {"counts": await uow.peeks.editor_counts()}
    )


async def action_peek(request: web.Request) -> web.Response:
    uow, body = request[UOW], await body_of(request)
    _known(body, "action")
    action = body.get("action")
    if not isinstance(action, str):
        raise Notice(BAD)
    link = await _link_of(uow, _id(request, "link_id"))
    row = await peek_studio.apply_action(uow, request.app[CONFIG], link, action)
    return web.json_response(
        peek_studio.item_json(link, row, peek_url=None)
        | {"counts": await uow.peeks.editor_counts()}
    )


def _resolve_media_path(
    peeks_dir: Path, link_id: int, kind: str, row: VideoPeek | None
) -> Path | None:
    if kind == "video.mp4":
        return peek_studio.video_file(peeks_dir, link_id)
    if kind == "strip.jpg":
        return peek_studio.strip_file(peeks_dir, link_id)
    if row and row.state == "ready" and row.token:
        return file_of(peeks_dir, row.token)
    return None


async def media(request: web.Request) -> web.StreamResponse:
    app, kind = request.app, request.match_info["kind"]
    raw = request.match_info["link_id"]
    if kind not in KINDS or not (raw.isascii() and raw.isdigit()) or len(raw) > ID_DIGITS:
        raise web.HTTPNotFound
    lid = int(raw)
    user_id = signed.verify(
        _purpose(lid), app[CONFIG].bot_token.get_secret_value(), request.match_info["signed"]
    )
    if user_id is None:
        raise web.HTTPNotFound
    async with app[MAKER]() as session:
        uow = Uow(session)
        user = await uow.users.get(user_id)
        is_adm = await admins.is_admin(uow, app[CONFIG], user_id)
        link = await uow.videos.get(lid)
        if not is_adm or (user is not None and user.blocked) or link is None or not link.active:
            raise web.HTTPNotFound
        row = await uow.peeks.get(lid) if kind == "peek.webp" else None
    path = _resolve_media_path(app[CONFIG].peeks_dir, lid, kind, row)
    if path is None or not path.is_file():
        raise web.HTTPNotFound
    if kind == "video.mp4":
        peek_studio.touch_if_old(path)
    try:
        return web.FileResponse(path, headers={"Content-Type": CONTENT_TYPES[kind]})
    except FileNotFoundError as err:
        raise web.HTTPNotFound from err


def add_routes(app: web.Application) -> None:
    router = app.router
    router.add_get("/api/admin/peeks", list_peeks)
    router.add_get("/api/admin/peeks/{link_id}", get_peek)
    router.add_post("/api/admin/peeks/{link_id}/cut", cut_peek)
    router.add_post("/api/admin/peeks/{link_id}/action", action_peek)
    router.add_get(MEDIA + "{signed}/{link_id}/{kind}", media)
