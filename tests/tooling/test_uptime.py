"""The outside uptime check (scripts/uptime.sh) and its Telegram notifier (scripts/alert.sh)."""

import asyncio
import os
import shutil
from pathlib import Path

import pytest
from aiohttp import web
from aiohttp.test_utils import TestServer

SCRIPTS = Path(__file__).parents[2] / "scripts"
BASH = shutil.which("bash")
pytestmark = pytest.mark.skipif(BASH is None, reason="needs bash and curl")


async def run(script: str, *args: str, **env: str) -> tuple[int, str]:
    assert BASH is not None
    process = await asyncio.create_subprocess_exec(
        BASH,
        str(SCRIPTS / script),
        *args,
        env={**os.environ, **env},
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.STDOUT,
    )
    out, _ = await process.communicate()
    return process.returncode or 0, out.decode()


def site(page: int = 200, body: str = '<div id="lb-boot">', health: int = 200) -> web.Application:
    async def game(_: web.Request) -> web.Response:
        return web.Response(status=page, text=body)

    async def healthz(_: web.Request) -> web.Response:
        return web.json_response({"ok": health == 200}, status=health)

    app = web.Application()
    app.router.add_get("/next/", game)
    app.router.add_get("/healthz", healthz)
    return app


async def check(app: web.Application) -> tuple[int, str]:
    async with TestServer(app) as server:
        base = str(server.make_url("")).rstrip("/")
        return await run("uptime.sh", GAMES_URL=base, UPTIME_RETRY_DELAY="0")


async def test_up_when_the_page_and_the_bot_answer() -> None:
    code, out = await check(site())
    assert code == 0, out
    assert "up:" in out


@pytest.mark.parametrize(
    ("app", "why"),
    [
        (site(health=503), "/healthz: 503"),
        (site(page=502), "/next/: 502"),
        (site(body="<html>Cloudflare error</html>"), "without the game page"),
    ],
)
async def test_down_names_what_failed(app: web.Application, why: str) -> None:
    code, out = await check(app)
    assert code == 1
    assert why in out


async def test_alert_without_its_secrets_sends_nothing_and_stays_green() -> None:
    code, out = await run("alert.sh", "🔴 down", ALERT_BOT_TOKEN="", ALERT_CHAT_ID="")
    assert code == 0
    assert "not set" in out
