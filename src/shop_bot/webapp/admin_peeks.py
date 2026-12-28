"""The owner's video preview editor API: /api/admin/peeks* and /media/peek-src/*.

Only admins get here: api_guard checks `/api/admin/*`, and `/media/peek-src/*` checks an HMAC
signature bound to `link_id` (`PURPOSE + "<link_id>:"`) plus live `admins.is_admin`, not-blocked,
and active-video checks on every request.

Every answer comes at once. A video still fetched is `preparing`, a piece still cut is `cutting`:
the page asks for the video again until it is neither (services/peek_jobs.py).
"""

import asyncio
import logging
from collections.abc import AsyncIterator
from contextlib import suppress
from pathlib import Path

from aiohttp import web

from shop_bot.db.models.video_peek import VideoPeek
from shop_bot.repos.uow import Uow
from shop_bot.repos.video_peek import FILTERS
from shop_bot.services import admins, peek_cache, peek_cut, peek_studio, video_delete
from shop_bot.services.channel_deleter import ChannelDeleter
from shop_bot.services.errors import Notice
from shop_bot.services.games.peek import file_of
from shop_bot.services.peek_jobs import PeekJobs
from shop_bot.webapp import signed
from shop_bot.webapp.admin_api import BAD, ID_DIGITS, _id, _known
from shop_bot.webapp.api import body_of
from shop_bot.webapp.keys import BOT, CHANNEL_DELETER, CONFIG, MAKER, PEEK_JOBS, UOW, USER_ID

logger = logging.getLogger(__name__)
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


def _urls(
    request: web.Request,
    link_id: int,
    prep: peek_cache.Prepared | None,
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
    uow, jobs = request[UOW], request.app[PEEK_JOBS]
    link = await peek_studio.active_link(uow, _id(request, "link_id"))
    if jobs.deleting(link.id):
        raise Notice(peek_studio.GONE)
    # looked at before the row is read: a cut that is over has written it by then
    cutting, cut_error = jobs.cutting(link.id), jobs.cut_error(link.id)
    prep = jobs.prepared(request[USER_ID], link.id)
    row = await uow.peeks.get(link.id)
    configured = request.app[CHANNEL_DELETER].configured
    deletable = await video_delete.can_delete(uow, link, configured=configured)
    return web.json_response(
        peek_studio.item_json(
            link, row, prep, *_urls(request, link.id, prep, row), can_delete=deletable
        )
        | {"preparing": prep is None, "cutting": cutting, "cut_error": cut_error}
        | {"counts": await uow.peeks.editor_counts()}
    )


async def delete_peek(request: web.Request) -> web.Response:
    """Deletes a regular main-channel video from Telegram and deactivates it in the archive."""
    counts = await video_delete.delete_video(
        request[UOW],
        request.app[MAKER],
        request.app[CONFIG],
        request.app[PEEK_JOBS],
        request.app[CHANNEL_DELETER],
        request[USER_ID],
        _id(request, "link_id"),
        bot=request.app[BOT],
    )
    return web.json_response({"deleted": True, "counts": counts})


async def cut_peek(request: web.Request) -> web.Response:
    """Starts the owner's cut; how it ended is told by `get_peek`."""
    body = await body_of(request)
    _known(body, "clips", "blur")
    if "clips" not in body:
        raise Notice(BAD)
    link = await peek_studio.active_link(request[UOW], _id(request, "link_id"))
    if request.app[PEEK_JOBS].deleting(link.id):
        raise Notice(peek_studio.GONE)
    wish = peek_studio.Wish(
        peek_studio.check_clips(body["clips"]),
        peek_studio.check_blur(body.get("blur", peek_cut.BLUR)),
    )
    request.app[PEEK_JOBS].start_cut(request[USER_ID], link.id, wish)
    return web.json_response({"cutting": True})


async def action_peek(request: web.Request) -> web.Response:
    """`auto` cuts the automatic piece again, `off` leaves the video without one."""
    uow, jobs, body = request[UOW], request.app[PEEK_JOBS], await body_of(request)
    _known(body, "action")
    action = body.get("action")
    link = await peek_studio.active_link(uow, _id(request, "link_id"))
    if jobs.deleting(link.id):
        raise Notice(peek_studio.GONE)
    if action == "auto":
        jobs.start_cut(request[USER_ID], link.id, None)
    elif action != "off":
        raise Notice(BAD)
    elif jobs.cutting(link.id):
        raise Notice("Превью ещё нарезается: скрой его, когда оно будет готово.")
    else:
        await peek_studio.hide(uow, request.app[CONFIG], link.id)
        jobs.forget_cut(link.id)
    return web.json_response({"cutting": action == "auto"})


def _resolve_media_path(
    peeks_dir: Path, link_id: int, kind: str, row: VideoPeek | None
) -> Path | None:
    if kind == "video.mp4":
        return peek_cache.video_file(peeks_dir, link_id)
    if kind == "strip.jpg":
        return peek_cache.strip_file(peeks_dir, link_id)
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
        peek_cache.touch_if_old(path)
    try:
        return web.FileResponse(path, headers={"Content-Type": CONTENT_TYPES[kind]})
    except FileNotFoundError as err:
        raise web.HTTPNotFound from err


async def _lifecycle(app: web.Application) -> AsyncIterator[None]:
    """The source videos live only while the server runs: what a crash left goes at the start."""
    peek_cache.clear_cache(app[CONFIG].peeks_dir)
    sweeper = asyncio.create_task(app[PEEK_JOBS].sweep())
    deleter = app[CHANNEL_DELETER]
    try:
        await deleter.load_from_db(app[MAKER])
    except Exception as err:
        deleter.mark_load_error()
        logger.warning("Failed to load deleter session from DB at startup: %s", type(err).__name__)
    warm_task = asyncio.create_task(deleter.warm()) if deleter.configured else None
    yield
    if warm_task is not None:
        warm_task.cancel()
        with suppress(asyncio.CancelledError):
            await warm_task
    sweeper.cancel()
    with suppress(asyncio.CancelledError):
        await sweeper
    await app[PEEK_JOBS].stop()
    await deleter.close()
    peek_cache.clear_cache(app[CONFIG].peeks_dir)


def add_routes(app: web.Application) -> None:
    app[PEEK_JOBS] = PeekJobs(app[BOT], app[MAKER], app[CONFIG])
    app[CHANNEL_DELETER] = ChannelDeleter(app[CONFIG])
    app.cleanup_ctx.append(_lifecycle)
    router = app.router
    router.add_get("/api/admin/peeks", list_peeks)
    router.add_get("/api/admin/peeks/{link_id}", get_peek)
    router.add_post("/api/admin/peeks/{link_id}/cut", cut_peek)
    router.add_post("/api/admin/peeks/{link_id}/action", action_peek)
    router.add_delete("/api/admin/peeks/{link_id}", delete_peek)
    router.add_get(MEDIA + "{signed}/{link_id}/{kind}", media)
