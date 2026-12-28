"""Main-admin API for connecting and managing the MTProto channel deleter account."""

import json
from collections.abc import AsyncIterator
from typing import Any

from aiohttp import web

from shop_bot.services import admin_journal, admins, main_only
from shop_bot.services.channel_deleter_types import (
    ACCOUNT_KEY,
    SESSION_KEY,
    load_account_dict,
    parse_channel_ref,
    public_account,
)
from shop_bot.services.channel_posts import CHANNEL_KEY
from shop_bot.services.deleter_auth import DeleterAuth
from shop_bot.services.errors import Notice
from shop_bot.webapp.admin_api import BAD, _known
from shop_bot.webapp.api import body_of
from shop_bot.webapp.keys import CHANNEL_DELETER, CONFIG, DELETER_AUTH, UOW, USER_ID

DISCONNECT_ACTION = "deleter_disconnect"


def _require_main(request: web.Request) -> None:
    main_only.require(request.app[CONFIG], request[USER_ID], main_only.DELETER)


def _str_field(body: dict[str, Any], key: str, max_len: int = 256) -> str:
    value = body.get(key)
    if not isinstance(value, str) or len(value) > max_len:
        raise Notice(BAD)
    return value


def _status_payload(
    deleter_source: str,
    api_ready: bool,
    decrypt_error: str,
    stored: dict[str, Any] | None,
    pending: dict[str, Any] | None,
) -> dict[str, Any]:
    if deleter_source == "db":
        account = public_account(stored)
        status = stored.get("channel_status") if stored else None
    elif decrypt_error:
        account = None
        status = {"ok": False, "code": "bad_session", "message": decrypt_error}
    else:
        account = None
        status = None
    return {
        "main_admin": True,
        "api_ready": api_ready,
        "source": deleter_source,
        "account": account,
        "pending": pending,
        "channel_status": status,
    }


async def get_deleter(request: web.Request) -> web.Response:
    if not admins.is_main(request.app[CONFIG], request[USER_ID]):
        return web.json_response({"main_admin": False})
    uow = request[UOW]
    deleter = request.app[CHANNEL_DELETER]
    stored = load_account_dict(await uow.settings.get(ACCOUNT_KEY))
    pending = await request.app[DELETER_AUTH].pending_status(request[USER_ID])
    payload = _status_payload(
        deleter.source, deleter.api_ready, deleter.db_decrypt_error, stored, pending
    )
    return web.json_response(payload)


async def start_deleter(request: web.Request) -> web.Response:
    _require_main(request)
    body = await body_of(request)
    _known(body, "phone")
    result = await request.app[DELETER_AUTH].start(
        request.app[CHANNEL_DELETER], request[USER_ID], _str_field(body, "phone", 64)
    )
    return web.json_response(result)


async def verify_deleter(request: web.Request) -> web.Response:
    _require_main(request)
    body = await body_of(request)
    _known(body, "code")
    result = await request.app[DELETER_AUTH].verify(
        request[UOW],
        request.app[CHANNEL_DELETER],
        request[USER_ID],
        _str_field(body, "code", 32),
    )
    return web.json_response(result)


async def password_deleter(request: web.Request) -> web.Response:
    _require_main(request)
    body = await body_of(request)
    _known(body, "password")
    result = await request.app[DELETER_AUTH].password(
        request[UOW],
        request.app[CHANNEL_DELETER],
        request[USER_ID],
        _str_field(body, "password"),
    )
    return web.json_response(result)


async def cancel_deleter(request: web.Request) -> web.Response:
    _require_main(request)
    await request.app[DELETER_AUTH].cancel(request[USER_ID])
    return web.json_response({"ok": True})


async def check_deleter(request: web.Request) -> web.Response:
    _require_main(request)
    uow = request[UOW]
    deleter = request.app[CHANNEL_DELETER]
    main_ch = parse_channel_ref(await uow.settings.get(CHANNEL_KEY))
    status = await deleter.check_rights(main_ch)
    stored = load_account_dict(await uow.settings.get(ACCOUNT_KEY))
    account: dict[str, Any] | None = None
    if deleter.source == "db" and stored is not None:
        stored["last_error"] = "" if status.ok else status.message
        stored["channel_status"] = status.to_dict()
        await uow.settings.set(ACCOUNT_KEY, json.dumps(stored, ensure_ascii=False))
        account = public_account(stored)
    return web.json_response(
        {"channel_status": status.to_dict(), "account": account, "source": deleter.source}
    )


async def delete_deleter(request: web.Request) -> web.Response:
    _require_main(request)
    uow = request[UOW]
    deleter = request.app[CHANNEL_DELETER]
    auth = request.app[DELETER_AUTH]
    async with auth._lock:
        stored = load_account_dict(await uow.settings.get(ACCOUNT_KEY))
        label = f"id {stored['tg_user_id']}" if stored and stored.get("tg_user_id") else "аккаунт"
        try:
            await deleter.disconnect_and_logout()
        finally:
            await uow.settings.set(SESSION_KEY, "")
            await uow.settings.set(ACCOUNT_KEY, "")
            admin_journal.note(uow, request[USER_ID], DISCONNECT_ACTION, label)
            await uow.commit()
    return web.json_response({"ok": True, "source": deleter.source})


async def _lifecycle(app: web.Application) -> AsyncIterator[None]:
    yield
    await app[DELETER_AUTH].close()


def add_routes(app: web.Application) -> None:
    app[DELETER_AUTH] = DeleterAuth(app[CONFIG])
    app.cleanup_ctx.append(_lifecycle)
    router = app.router
    router.add_get("/api/admin/deleter", get_deleter)
    router.add_post("/api/admin/deleter/start", start_deleter)
    router.add_post("/api/admin/deleter/verify", verify_deleter)
    router.add_post("/api/admin/deleter/password", password_deleter)
    router.add_post("/api/admin/deleter/cancel", cancel_deleter)
    router.add_post("/api/admin/deleter/check", check_deleter)
    router.add_delete("/api/admin/deleter", delete_deleter)
