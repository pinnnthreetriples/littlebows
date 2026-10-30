from __future__ import annotations

from types import SimpleNamespace
from typing import Any

import pytest
from telethon import functions, types
from telethon.errors import InviteRequestSentError

from shop_bot.services.copier.config import CopierConfig
from shop_bot.services.copier.engine import ChannelCopier
from shop_bot.services.copier.media import build_buttons, split_text, utf16_len
from tests.unit.copier_fakes import FakeClient, cb_button, make, msg, url_button


def test_split_text_utf16_entities() -> None:
    bold = types.MessageEntityBold(offset=7, length=4)
    parts = split_text("😀😀😀 bold", [bold], 8)
    assert [p[0] for p in parts] == ["😀😀😀", "bold"]
    assert parts[0][1] == [] and (parts[1][1][0].offset, parts[1][1][0].length) == (0, 4)

    spanning = split_text("aaaa bbbb", [types.MessageEntityBold(2, 6)], 5)
    assert [(p[0], p[1][0].offset, p[1][0].length) for p in spanning] == [
        ("aaaa", 2, 2),
        ("bbbb", 0, 3),
    ]

    assert [p[0] for p in split_text("😀😀", [], 3)] == ["😀", "😀"]
    assert utf16_len("😀a") == 3
    assert all(utf16_len(p[0]) <= 4096 for p in split_text("word " * 3000, [], 4096))


@pytest.mark.asyncio
async def test_long_caption_goes_to_separate_message(tmp_path: Any) -> None:
    long_text = "слово " * 300
    photo = msg(1, long_text, media=types.MessageMediaPhoto(), file=None, document=None)
    writer = FakeClient(bot=True)
    copier = make(FakeClient([photo]), writer)
    path = tmp_path / "p.jpg"
    path.write_bytes(b"x")

    async def fake_download(_m: Any) -> str:
        return str(path)

    copier._download = fake_download  # type: ignore[method-assign]
    result = await copier.run()
    assert result["copied"] == 1
    assert writer.files[0]["caption"] is None
    assert writer.sent[0]["text"].strip() == long_text.strip()
    assert [e[0] for e in writer.events] == ["file", "send"]


@pytest.mark.asyncio
async def test_short_caption_stays_for_premium_user_up_to_4096() -> None:
    copier = make(FakeClient(), FakeClient())
    copier.premium = True
    assert copier._plan_caption("a" * 3000, [])[2] is None
    copier.is_bot = True
    assert copier._plan_caption("a" * 3000, [])[2] is not None


def test_build_buttons_keeps_only_url_buttons_and_rows() -> None:
    markup = types.ReplyInlineMarkup(
        rows=[
            types.KeyboardInlineButtonRow(
                buttons=[url_button("A", "https://a.io"), cb_button("cb")]
            ),
            types.KeyboardInlineButtonRow(buttons=[cb_button("cb2")]),
            types.KeyboardInlineButtonRow(
                buttons=[url_button("B", "https://b.io"), url_button("C", "https://c.io")]
            ),
        ]
    )
    rows = build_buttons(msg(1, reply_markup=markup))
    assert rows is not None
    assert [[b.text for b in r] for r in rows] == [["A"], ["B", "C"]]
    assert build_buttons(msg(1)) is None
    assert build_buttons(msg(1, reply_markup=object())) is None


@pytest.mark.asyncio
async def test_buttons_and_preview_on_text_posts() -> None:
    markup = types.ReplyInlineMarkup(
        rows=[types.KeyboardInlineButtonRow(buttons=[url_button("A", "https://a.io")])]
    )
    web = types.MessageMediaWebPage(webpage=types.WebPageEmpty(id=1))
    reader = FakeClient([msg(1, "with", reply_markup=markup, media=web), msg(2, "plain")])
    writer = FakeClient(bot=True)
    await make(reader, writer).run()
    first, second = writer.sent
    assert first["link_preview"] is True and first["buttons"] is not None
    assert second["link_preview"] is False and second["buttons"] is None


class InviteClient:
    def __init__(self, first: Any, joined: Any = None, error: Exception | None = None) -> None:
        self.first, self.joined, self.error, self.requests = first, joined, error, []

    async def __call__(self, request: Any) -> Any:
        self.requests.append(type(request).__name__)
        if isinstance(request, functions.messages.CheckChatInviteRequest):
            return self.first
        if self.error:
            raise self.error
        return SimpleNamespace(chats=[self.joined])

    async def get_entity(self, peer: Any) -> Any:
        return f"entity:{peer}"


@pytest.mark.asyncio
async def test_invite_link_already_member_and_join() -> None:
    chat = SimpleNamespace(title="c")
    already = InviteClient(types.ChatInviteAlready(chat=chat))
    copier = ChannelCopier(
        already, already, CopierConfig(source="https://t.me/+AbC_d-1", target="@t")
    )  # type: ignore[arg-type]
    await copier._resolve_entities()
    assert copier.source_entity is chat and already.requests == ["CheckChatInviteRequest"]
    assert copier.target_entity == "entity:@t"

    joiner = InviteClient(SimpleNamespace(title="c"), joined=chat)
    copier2 = ChannelCopier(joiner, joiner, CopierConfig(source="joinchat/AbC", target="@t"))  # type: ignore[arg-type]
    await copier2._resolve_entities()
    assert copier2.source_entity is chat and joiner.requests == [
        "CheckChatInviteRequest",
        "ImportChatInviteRequest",
    ]


@pytest.mark.asyncio
async def test_invite_join_request_needs_approval() -> None:
    client = InviteClient(SimpleNamespace(title="c"), error=InviteRequestSentError(request=None))
    copier = ChannelCopier(client, client, CopierConfig(source="https://t.me/+abc", target="@t"))  # type: ignore[arg-type]
    with pytest.raises(ValueError, match="одобрить"):
        await copier._resolve_entities()
