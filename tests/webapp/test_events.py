"""POST /api/events (webapp/events.py): only listed events with checked properties reach analytics, under the
player's anonymous ID, dated by the server; batches, sizes and the per-player rate are capped."""

import json
from datetime import UTC, datetime, timedelta
from types import SimpleNamespace
from typing import Any

import pytest
from aiohttp.test_utils import TestClient
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.anon import anon_id
from shop_bot.webapp import events
from tests.analytics_capture import SALT, Recorder
from tests.webapp.conftest import PLAYER, auth, open_game


def batch(*items: dict[str, Any]) -> dict[str, Any]:
    return {"events": list(items)}


async def post(web: TestClient, body: Any, headers: dict[str, str] | None = None) -> int:
    data = body if isinstance(body, bytes) else json.dumps(body)
    answer = await web.post(events.PATH, data=data, headers=auth() if headers is None else headers)
    return answer.status


async def test_off_without_analytics(web: TestClient) -> None:
    assert await post(web, batch({"name": "game_ready"})) == 404


async def test_a_listed_event_reaches_analytics_cleaned(
    web: TestClient, analytics_events: Recorder
) -> None:
    sent = {
        "name": "game_ready",
        "props": {"load_ms": 4200, "quality": "high", "platform": "android", "name": "Анна"},
        "ago": 3000,
    }
    before = datetime.now(UTC)
    assert await post(web, batch(sent)) == 204
    [event] = analytics_events.events
    assert event["event"] == "game_ready"
    assert event["distinct_id"] == anon_id(SALT, PLAYER)
    assert event["properties"] == {
        "load_ms": 4200,
        "quality": "high",
        "platform": "android",
        "source": "game",
        "lang": "ru",
    }
    assert before - timedelta(seconds=4) < event["timestamp"] < before - timedelta(seconds=2)
    assert str(PLAYER) not in repr(event)


@pytest.mark.parametrize(
    ("props", "kept"),
    [
        ({"scene": "home", "from": "Profile"}, {"scene": "home"}),
        ({"scene": "x" * 25}, {}),
        ({"scene": "дом"}, {}),
        ({"scene": 7}, {}),
        ({"scene": "home", "extra": "1"}, {"scene": "home"}),
        ({"scene": "ivan_petrov_1990"}, {}),
    ],
    ids=["capital", "long", "cyrillic", "number", "unlisted", "made-up"],
)
async def test_only_checked_values_pass(
    web: TestClient, analytics_events: Recorder, props: dict[str, Any], kept: dict[str, Any]
) -> None:
    assert await post(web, batch({"name": "scene_view", "props": props})) == 204
    got = {
        k: v
        for k, v in analytics_events.events[0]["properties"].items()
        if k not in ("source", "lang")
    }
    assert got == kept


@pytest.mark.parametrize(
    "value",
    [True, -1, 101, 50.5, "50"],
    ids=["bool", "negative", "over", "fraction", "text"],
)
async def test_a_number_out_of_its_range_is_dropped(
    web: TestClient, analytics_events: Recorder, value: Any
) -> None:
    assert (
        await post(
            web, batch({"name": "dead_tap", "props": {"x": value, "y": 40, "scene": "home"}})
        )
        == 204
    )
    assert analytics_events.events[0]["properties"].get("x") is None
    assert analytics_events.events[0]["properties"]["y"] == 40


async def test_the_speed_on_a_players_phone_is_kept(
    web: TestClient, analytics_events: Recorder
) -> None:
    shown = {"ms": 3100, "first": True, "quality": "low", "platform": "android"}
    look = {"scene": "room", "quality": "low", "fps_p95": "45_55", "frames": 900}
    look |= {"over_18": 40, "over_50": 2}
    sent = batch({"name": "game_shown", "props": shown}, {"name": "perf_summary", "props": look})
    assert await post(web, sent) == 204
    got = [event["properties"] for event in analytics_events.events]
    assert got == [{**props, "source": "game", "lang": "ru"} for props in (shown, look)]


async def test_unknown_events_and_junk_are_dropped(
    web: TestClient, analytics_events: Recorder
) -> None:
    body = batch(
        {"name": "$identify", "props": {"$set": {"name": "Анна"}}},
        {"name": "pageview"},
        {"name": []},
        {"name": {"a": 1}},
        "text",
        5,
        None,
        {"name": "scene_view"},
    )
    assert await post(web, body) == 204
    assert analytics_events.names() == ["scene_view"]


async def test_a_date_from_too_long_ago_counts_as_now(
    web: TestClient, analytics_events: Recorder
) -> None:
    before = datetime.now(UTC)
    for ago in (events.MAX_AGO_MS + 1, -5, True, "100"):
        assert await post(web, batch({"name": "scene_view", "ago": ago})) == 204
    assert all(e["timestamp"] >= before - timedelta(seconds=1) for e in analytics_events.events)


@pytest.mark.parametrize(
    ("body", "status"),
    [
        (b"not json", 400),
        (json.dumps([1, 2]).encode(), 400),
        (json.dumps({"events": "x"}).encode(), 400),
        (json.dumps(batch(*[{"name": "scene_view"}] * (events.MAX_EVENTS + 1))).encode(), 400),
        (b"{" + b" " * events.MAX_BYTES + b"}", 413),
        (b"[" * 5000, 400),
    ],
    ids=["text", "list", "events-text", "too-many", "too-big", "deep"],
)
async def test_bad_batches_are_refused(
    web: TestClient, analytics_events: Recorder, body: bytes, status: int
) -> None:
    assert await post(web, body) == status
    assert analytics_events.events == []


async def test_without_a_sign_in_nothing_is_taken(
    web: TestClient, analytics_events: Recorder
) -> None:
    assert await post(web, batch({"name": "scene_view"}), headers={}) == 401
    assert analytics_events.events == []


async def test_a_player_sends_at_most_his_share_a_minute(
    web: TestClient, analytics_events: Recorder, monkeypatch: pytest.MonkeyPatch
) -> None:
    # all of it is sent within one minute: the count starts anew on every whole minute of the clock
    monkeypatch.setattr(events, "time", SimpleNamespace(monotonic=lambda: 30.0))
    full = batch(*[{"name": "scene_view", "props": {"scene": "home"}}] * events.MAX_EVENTS)
    answers = [await post(web, full) for _ in range(events.PER_USER // events.MAX_EVENTS + 2)]
    assert len(analytics_events.events) == events.PER_USER
    assert answers[-1] == 429 and answers[0] == 204


def test_the_budget_resets_every_minute_and_caps_the_total() -> None:
    budget = events.Budget()
    assert budget.take(1, events.PER_USER + 5, now=0) == events.PER_USER
    assert budget.take(1, 1, now=30) == 0
    assert budget.take(1, 1, now=61) == 1
    budget.total = events.IN_ALL
    assert budget.take(2, 1, now=62) == 0


async def test_the_state_says_whether_events_are_taken(
    web: TestClient, sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    await open_game(sessionmaker)
    off = await (await web.get("/api/state", headers=auth())).json()
    monkeypatch.setattr(events.analytics, "on", lambda: True)
    on = await (await web.get("/api/state", headers=auth())).json()
    assert (off["events"], on["events"]) == (False, True)


async def test_telegrams_version_is_kept_as_a_number(
    web: TestClient, analytics_events: Recorder
) -> None:
    props = {"tg_version": "7.10", "platform": "ios", "quality": "lite"}
    assert (
        await post(
            web,
            batch(
                {"name": "page_open", "props": props},
                {"name": "page_open", "props": {"tg_version": "v7"}},
            ),
        )
        == 204
    )
    assert analytics_events.events[0]["properties"]["tg_version"] == "7.10"
    assert "tg_version" not in analytics_events.events[1]["properties"]


async def test_a_chunked_batch_is_read_whole(web: TestClient, analytics_events: Recorder) -> None:
    """No Content-Length, the body in pieces: all of it is read, and its size still counts."""

    async def pieces(data: bytes):
        for at in range(0, len(data), 100):
            yield data[at : at + 100]

    small = json.dumps(batch(*[{"name": "scene_view", "props": {"scene": "home"}}] * 20)).encode()
    answer = await web.post(events.PATH, data=pieces(small), headers=auth())
    assert answer.status == 204
    assert len(analytics_events.events) == 20
    big = b'{"events": [], "pad": "' + b"x" * events.MAX_BYTES + b'"}'
    assert (await web.post(events.PATH, data=pieces(big), headers=auth())).status == 413


async def test_a_visit_of_the_reels_is_one_event_and_a_spin_none(
    web: TestClient, analytics_events: Recorder
) -> None:
    props = dict.fromkeys(events.SCHEMA["reels_visit"], 3)
    visit = {"name": "reels_visit", "props": props | {"spins": "50", "player": 7}}
    assert await post(web, batch(visit, {"name": "reels_round", "props": {"taps": 4}})) == 204
    [event] = analytics_events.events
    del props["spins"]  # not a number
    assert event["properties"] == props | {"source": "game", "lang": "ru"}


def test_reels_demo_counts_and_duration_are_bounded_integers() -> None:
    click = {"demo_spins": 2, "ms": 600_000}
    junk = {"note": "x" * 1000, "source": "server", "player": 7}
    for name, props in (("reels_demo_buy", click), ("reels_visit", click | {"spins": 0})):
        assert events.clean({"name": name, "props": props | junk}) == (name, props, 0)
        for bad in (True, -1, 1.5, "1" * 1000, 86_400_001):
            raw = {"name": name, "props": {"demo_spins": bad, "ms": bad}}
            assert events.clean(raw) == (name, {}, 0)
    assert events.clean(
        {"name": "reels_demo_buy", "props": {"demo_spins": 100_001, "ms": 600_001}}
    ) == (
        "reels_demo_buy",
        {},
        0,
    )


@pytest.mark.parametrize("name", ["withdraw_blocked", "withdraw_requested", "ping_sent"])
def test_server_only_events_cannot_be_posted(name: str) -> None:
    assert events.clean({"name": name, "props": {"source": "server"}}) is None
