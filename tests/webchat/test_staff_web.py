"""Webchat tests for /w?ref= query preservation, visit logging, and attributed web guests."""

from aiohttp.test_utils import TestClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.antifraud import UserSignal
from shop_bot.db.models.staff import LinkClick, UserAttribution
from shop_bot.repos.uow import Uow


async def test_web_redirect_preserves_ref_and_guest_tracks_link_and_signal(
    site: TestClient, sessionmaker: async_sessionmaker
) -> None:
    async with sessionmaker() as session:
        uow = Uow(session)
        staff = await uow.staff.create("Вика", rate_shop_bps=4000)
        link = await uow.staff.create_link(staff.id, "vika_site", "Site Ads")
        await uow.commit()
        staff_id, link_id = staff.id, link.id
    # /w?ref=vika_site redirects to /w/?ref=vika_site without stripping query string.
    redir = await site.get("/w?ref=vika_site", allow_redirects=False)
    assert redir.status == 302 and redir.headers["Location"] == "/w/?ref=vika_site"
    # /w/api/hello?ref=vika_site records one deduplicated web visit.
    headers = {"User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X)"}
    assert (await site.get("/w/api/hello?ref=vika_site", headers=headers)).status == 200
    assert (await site.get("/w/api/hello?ref=vika_site", headers=headers)).status == 200
    # POST /w/api/guest with ref attributes the new guest and records antifraud signal.
    resp = await site.post("/w/api/guest", json={"ref": "vika_site"}, headers=headers)
    assert resp.status == 200
    async with sessionmaker() as session:
        clicks = (
            await session.scalars(select(LinkClick).where(LinkClick.link_id == link_id))
        ).all()
        kinds = sorted(c.kind for c in clicks)
        assert kinds == ["new", "visit"]
        attr = await session.scalar(
            select(UserAttribution).where(UserAttribution.staff_id == staff_id)
        )
        assert attr is not None and attr.channel == "web"
        sig = await session.scalar(select(UserSignal).where(UserSignal.user_id == attr.user_id))
        assert sig is not None
