"""A shop with «Барабаны» open to PLAYER, a spin over the API, and the shapes of its answers."""

from aiohttp.test_utils import TestClient
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.reels import ReelPrize
from shop_bot.repos.uow import Uow
from shop_bot.services import throttle
from shop_bot.services.games.reels.terms import SWITCH
from tests.reels_setup import no_prizes, past, prize, setup
from tests.webapp.conftest import PLAYER, auth
from tests.webapp.contract_shapes import check, kinds

URL = "/api/reels/spin"


async def shop(maker: async_sessionmaker, *prizes: ReelPrize, on: bool = True, **user) -> None:
    async with maker() as session:
        uow = Uow(session)
        await setup(uow, *prizes, user_id=PLAYER, **{"game_tries": 5} | user)
        await uow.settings.set(SWITCH, "1" if on else "0")
        await uow.commit()


async def spin(web: TestClient, request_id: str, user_id: int = PLAYER, **body) -> tuple[int, dict]:
    sent = {"request_id": request_id} | body
    resp = await web.post(URL, headers=auth(user_id), json=sent)
    if resp.content_type != "application/json":
        return resp.status, {}
    answer = await resp.json()
    if resp.status == 200:
        check(answer, "Play")
    return resp.status, answer


def _of_all(name: str, *bodies: dict) -> dict[str, str]:
    """The fields of several answers of one address: a field that may be null says so."""
    found = kinds(list(bodies), name)
    return {at.replace(f"{name}[]", name, 1): kind for at, kind in found.items() if at != name}


async def _prizes(maker: async_sessionmaker, *prizes: ReelPrize) -> None:
    async with maker() as session:
        uow = Uow(session)
        await no_prizes(uow)
        uow.session.add_all(prizes)
        await uow.settings.set(SWITCH, "1")
        await uow.commit()


async def _page(web: TestClient) -> dict:
    resp = await web.get("/api/reels", headers=auth())
    assert resp.status == 200
    page = await resp.json()
    check(page, "ServerReels")
    return page


async def shapes_of_the_answers(web: TestClient, maker: async_sessionmaker) -> dict[str, str]:
    """`reels` (GET /api/reels before anything happened, with won videos and a round of gears
    waiting, and closed with them) and `spin` (POST /api/reels/spin that won stars, without gears,
    with them, and repeated after the closing). PLAYER exists already."""
    await _prizes(maker, prize("videos", 2))
    async with maker() as session:
        uow = Uow(session)
        await uow.users.add_tries(PLAYER, 5, bonus=False, kind="buy")
        await uow.commit()
    quiet, answers = await _page(web), [await spin(web, "contract-01")]
    await _prizes(maker, prize("stars", 5))
    async with maker() as session:
        round_ = (await past(Uow(session), offers=True, user_id=PLAYER)).play_id
    waiting = await _page(web)
    for request_id, gears in (("contract-02", {}), ("contract-03", {"round": round_, "caught": 8})):
        throttle.reset()
        answers.append(await spin(web, request_id, **gears))
    assert [status for status, _ in answers] == [200, 200, 200]
    async with maker() as session:
        await Uow(session).settings.set(SWITCH, "0")
        await session.commit()
    closed, again = await _page(web), (await spin(web, "contract-03"))[1]
    stars = [body for _, body in answers[1:]]
    return _of_all("reels", quiet, waiting, closed) | _of_all("spin", *stars, again)
