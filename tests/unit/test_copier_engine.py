from __future__ import annotations

from typing import Any

import pytest
from telethon import types
from telethon.errors import PremiumAccountRequiredError, RPCError

from tests.unit.copier_fakes import FakeClient, make, msg


@pytest.mark.asyncio
async def test_tmpdir_created_in_run_only() -> None:
    copier = make(FakeClient(), FakeClient())
    assert copier.tmpdir == ""
    await copier.run()
    assert copier.tmpdir


@pytest.mark.asyncio
async def test_emoji_fallback_keeps_free_then_strips_all() -> None:
    free, paid = types.MessageEntityCustomEmoji(0, 2, 1), types.MessageEntityCustomEmoji(2, 2, 2)
    writer = FakeClient()
    copier = make(FakeClient(), writer)
    copier.emoji_free.update({1: True, 2: False})
    calls: list[list[int]] = []

    async def call(ents: list[Any]) -> str:
        calls.append([e.document_id for e in ents])
        if any(e.document_id == 2 for e in ents):
            raise PremiumAccountRequiredError(request=None)
        return "ok"

    assert await copier._send_entities(call, [free, paid]) == "ok"
    assert calls == [[1, 2], [1]]
    assert copier._emoji_lost

    calls.clear()

    async def call_all(ents: list[Any]) -> str:
        calls.append([e.document_id for e in ents])
        if ents:
            raise RPCError(None, "DOCUMENT_INVALID")
        return "ok"

    assert await copier._send_entities(call_all, [free, paid]) == "ok"
    assert calls == [[1, 2], [1], []]


@pytest.mark.asyncio
async def test_emoji_stripped_stat() -> None:
    paid = types.MessageEntityCustomEmoji(0, 2, 7)
    writer = FakeClient()
    original = writer.send_message

    async def flaky(entity: Any, text: str, **kw: Any) -> Any:
        if kw["formatting_entities"]:
            raise PremiumAccountRequiredError(request=None)
        return await original(entity, text, **kw)

    writer.send_message = flaky  # type: ignore[method-assign]
    reader = FakeClient([msg(1, "ab", entities=[paid])])
    result = await make(reader, writer).run()
    assert (result["copied"], result["emoji_stripped"]) == (1, 1)
    assert writer.sent[0]["formatting_entities"] == []


@pytest.mark.asyncio
async def test_bot_clears_target_by_ids_after_copy() -> None:
    existing = [msg(i) for i in (1, 2, 4, 5, 250)]
    writer = FakeClient(existing, bot=True)
    reader = FakeClient([msg(1, "new")])
    seen: list[int] = []

    async def cb(boundary: int) -> None:
        seen.append(boundary)

    copier = make(reader, writer, clear_mode="all")
    copier.boundary_cb = cb
    result = await copier.run()
    assert writer.iter_calls == 0
    assert seen == [251]
    assert result["delete_before_id"] == 251 and result["cleared"] == 5
    sends = [i for i, e in enumerate(writer.events) if e[0] == "send"]
    deletes = [i for i, e in enumerate(writer.events) if e[0] == "delete"]
    assert writer.events[sends[0]] == ("send", "🔄")
    assert writer.sent[0]["silent"] is True
    assert writer.deleted[0] == [251]
    assert writer.deleted[1:] == [[1, 2, 4, 5, 250]]
    assert max(sends) < deletes[-1]
    assert 252 in writer.messages


@pytest.mark.asyncio
async def test_user_writer_deletes_only_old_posts_after_copy() -> None:
    writer = FakeClient([msg(i) for i in range(1, 6)])
    reader = FakeClient([msg(1, "new1"), msg(2, "new2")])
    seen: list[int] = []

    async def cb(boundary: int) -> None:
        seen.append(boundary)

    copier = make(reader, writer, clear_target=True)
    copier.boundary_cb = cb
    result = await copier.run()
    assert seen == [6]
    assert writer.events[-1] == ("delete", [5, 4, 3, 2, 1])
    assert [e[0] for e in writer.events[:2]] == ["send", "send"]
    assert result["cleared"] == 5 and sorted(writer.messages) == [6, 7]


@pytest.mark.asyncio
async def test_resume_reuses_boundary_and_skips_done_posts() -> None:
    writer = FakeClient([msg(i) for i in range(1, 8)])
    reader = FakeClient([msg(i, f"p{i}") for i in range(1, 6)])
    progress: list[tuple[int, int, int, int]] = []

    async def prog(*args: int) -> None:
        progress.append(args)  # type: ignore[arg-type]

    async def cb(_b: int) -> None:
        raise AssertionError("boundary already known")

    copier = make(reader, writer, clear_target=True, resume_after_id=3, delete_before_id=4)
    copier.progress_cb, copier.boundary_cb = prog, cb
    result = await copier.run()
    assert [s["text"] for s in writer.sent] == ["p4", "p5"]
    assert progress == [(1, 0, 0, 4), (2, 0, 0, 5)]
    assert writer.deleted == [[3, 2, 1]]
    assert result["last_source_id"] == 5


@pytest.mark.asyncio
async def test_limit_counts_latest_posts_with_album_as_one() -> None:
    items = [msg(1), msg(2), msg(3), msg(4), msg(5, grouped_id=9), msg(6, grouped_id=9)]
    writer = FakeClient()
    result = await make(FakeClient(items), writer, limit=2).run()
    assert [s["text"] for s in writer.sent] == ["x", "x", "x"]
    assert result["last_source_id"] == 6 and result["copied"] == 3
    writer2 = FakeClient()
    await make(FakeClient(items), writer2, limit=1).run()
    assert len(writer2.sent) == 2


@pytest.mark.asyncio
async def test_sends_raw_text_not_markdown_unparse() -> None:
    # Telethon's message.text is markdown-unparsed; the entities belong to the raw message.message.
    bold = types.MessageEntityBold(0, 4)
    reader = FakeClient([msg(1, "**bold** tail", message="bold tail", entities=[bold])])
    writer = FakeClient()
    await make(reader, writer).run()
    assert writer.sent[0]["text"] == "bold tail"


@pytest.mark.asyncio
async def test_poll_is_cloned_from_media_poll() -> None:
    question = types.TextWithEntities("Q?", [])
    answers = [types.PollAnswer(types.TextWithEntities(t, []), t.encode()) for t in ("a", "b")]
    poll = types.Poll(id=5, question=question, answers=answers, hash=1)
    media = types.MessageMediaPoll(poll=poll, results=types.PollResults())
    reader = FakeClient([msg(1, "", media=media, poll=media)])
    writer = FakeClient()
    result = await make(reader, writer).run()
    assert result["copied"] == 1
    sent = writer.files[0]["file"]
    assert (
        isinstance(sent, types.InputMediaPoll)
        and sent.poll.question.text == "Q?"
        and sent.poll.id == 0
    )


@pytest.mark.asyncio
async def test_progress_is_saved_before_the_pacing_sleep() -> None:
    # A restart during the sleep must find the sent post already recorded, or the resume reposts it.
    reader = FakeClient([msg(1, "a"), msg(2, "b")])
    copier = make(reader, FakeClient())
    events: list[Any] = []

    async def progress(copied: int, _failed: int, _skipped: int, last: int) -> None:
        events.append(("saved", last))

    async def pacing(**_kw: Any) -> None:
        events.append("sleep")

    copier.progress_cb = progress
    copier._apply_pacing = pacing  # type: ignore[method-assign]
    await copier.run()
    assert events[:4] == [("saved", 1), "sleep", ("saved", 2), "sleep"]
