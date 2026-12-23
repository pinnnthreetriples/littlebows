"""Guests of the web version: an account without Telegram, shown on the site, moved to Telegram."""

from collections.abc import AsyncIterator
from dataclasses import dataclass

import pytest
from aiogram import Bot
from aiogram.methods import SendInvoice, SendMessage, SendVideo
from aiogram.types import (
    BufferedInputFile,
    InlineKeyboardButton,
    InlineKeyboardMarkup,
    LabeledPrice,
)
from sqlalchemy import select

from shop_bot.db.models.shop import Order, User
from shop_bot.repos.uow import Uow
from shop_bot.services import web_guests
from shop_bot.services.identity import GUEST_MAX, GUEST_MIN, is_web_guest
from shop_bot.services.web_guests import Merged
from shop_bot.webchat.bot import WebSession
from shop_bot.webchat.calls import made_call, waiting_call
from shop_bot.webchat.chat import WebChat
from shop_bot.webchat.guests import Adoption, GuestRoute
from shop_bot.webchat.hub import Hub
from shop_bot.webchat.page import STATIC
from shop_bot.webchat.store import ChatStore
from tests.handlers.harness import TEST_TOKEN, RecordingSession

GUEST = GUEST_MIN + 12345
TG = 777


def _start(link: str) -> str:
    return link.split("?start=", 1)[1]


def test_guests_have_a_range_of_their_own() -> None:
    assert is_web_guest(GUEST) and is_web_guest(GUEST_MAX - 1)
    assert not is_web_guest(TG) and not is_web_guest(GUEST_MAX)


def test_the_link_names_its_guest_and_cannot_be_forged() -> None:
    link = web_guests.adopt_link("shop_test_bot", TEST_TOKEN, GUEST)
    assert link.startswith("https://t.me/shop_test_bot?start=web_")
    start = _start(link)
    assert len(start) <= 64
    assert web_guests.guest_of(TEST_TOKEN, start) == GUEST
    assert web_guests.guest_of("2:other", start) is None
    assert web_guests.guest_of(TEST_TOKEN, start[:-1] + ("0" if start[-1] != "0" else "1")) is None
    other = _start(web_guests.adopt_link("b", TEST_TOKEN, GUEST + 1))
    head, stamp, _ = start.removeprefix("web_").split("_")
    assert web_guests.guest_of(TEST_TOKEN, f"web_1_{stamp}_{other[-24:]}") is None
    later = int(stamp, 36) + 1
    assert web_guests.guest_of(TEST_TOKEN, f"web_{head}_{later:x}_{start[-24:]}") is None
    for junk in ("web_", "web_ж_1", "promo", "web_zzzzzzzzzzzzzz_1_1", "web_1_" + start[-24:]):
        assert web_guests.guest_of(TEST_TOKEN, junk) is None
    old_form = f"web_{head}_{start[-24:]}"  # a link made before links had a time
    assert web_guests.guest_of(TEST_TOKEN, old_form) is None


def test_the_link_lasts_a_day() -> None:
    issued = 1_800_000_000.0
    start = _start(web_guests.adopt_link("shop_test_bot", TEST_TOKEN, GUEST_MAX - 1, now=issued))
    assert len(start) <= 64
    day = web_guests.LINK_SECONDS
    assert web_guests.guest_of(TEST_TOKEN, start, now=issued + day - 1) == GUEST_MAX - 1
    assert web_guests.guest_of(TEST_TOKEN, start, now=issued + day + 1) is None


async def test_a_guest_merges_into_the_telegram_account(uow: Uow) -> None:
    guest_id = await web_guests.new_guest(uow)
    assert is_web_guest(guest_id)
    guest = await uow.users.get(guest_id)
    assert guest is not None and guest.first_name == "" and guest.source == "web"
    guest.bonus_tries, guest.lang = 2, "en"
    uow.add(Order(user_id=guest_id, product_name="🎬 Видео ×1", price_cents=1, total_cents=1))
    uow.add(User(id=TG, first_name="Таня", bonus_tries=1))
    await uow.web_chat.ensure(guest_id)
    await uow.web_chat.ensure(TG)
    await uow.flush()

    assert await web_guests.merge(uow, guest_id, TG) is Merged.MOVED
    await uow.commit()

    user = await uow.users.get(TG)
    assert user is not None and user.bonus_tries == 3 and user.lang == "en"
    assert await uow.users.get(guest_id) is None
    orders = (await uow.session.scalars(select(Order.user_id))).all()
    assert list(orders) == [TG]
    record = await uow.web_chat.guest(guest_id)
    assert record is not None and record.merged_into == TG and record.merged_at is not None
    assert await web_guests.merge(uow, guest_id, TG) is Merged.NOTHING  # once
    assert await web_guests.merge(uow, TG + 1, TG) is Merged.NOTHING  # no such guest


async def test_a_guest_is_never_merged_into_itself_or_another_guest(uow: Uow) -> None:
    """The site once sent a guest's own «open in Telegram» link back to the bot as the guest:
    merging a guest into itself deletes its account."""
    guest_id = await web_guests.new_guest(uow)
    other = await web_guests.new_guest(uow)
    guest = await uow.users.get(guest_id)
    assert guest is not None
    guest.bonus_tries = 2
    await uow.web_chat.ensure(guest_id)
    await uow.flush()

    assert await web_guests.merge(uow, guest_id, guest_id) is Merged.NOTHING
    assert await web_guests.merge(uow, guest_id, other) is Merged.NOTHING
    await uow.commit()

    kept = await uow.users.get(guest_id)
    assert kept is not None and kept.bonus_tries == 2
    record = await uow.web_chat.guest(guest_id)
    assert record is not None and record.merged_into is None


def test_a_call_waits_and_comes_back_for_another_chat() -> None:
    invoice = SendInvoice(
        chat_id=GUEST,
        title="Видео",
        description="3 видео",
        payload="inv-7",
        currency="XTR",
        prices=[LabeledPrice(label="Видео", amount=50)],
        protect_content=True,
    )
    call = waiting_call(invoice)
    assert call is not None
    made = made_call(call, TG)
    assert isinstance(made, SendInvoice) and made.chat_id == TG and made.payload == "inv-7"
    upload = SendVideo(chat_id=GUEST, video=BufferedInputFile(b"v", "v.mp4"))
    assert waiting_call(upload) is None
    assert made_call({"type": "Nonsense", "data": {}}, TG) is None
    assert made_call({"type": "SendInvoice", "data": {"title": 5}}, TG) is None


@dataclass
class Rig:
    bot: Bot
    chat: WebChat
    telegram: RecordingSession


@pytest.fixture
async def rig(tmp_path) -> AsyncIterator[Rig]:
    store = ChatStore(f"sqlite+aiosqlite:///{tmp_path / 'web.db'}")
    chat = WebChat(store, Hub(), TEST_TOKEN)
    telegram = RecordingSession()
    bot = Bot(TEST_TOKEN, session=telegram)
    bot.session.middleware(GuestRoute(WebSession(bot.session, chat)))
    yield Rig(bot, chat, telegram)
    await store.close()


async def test_what_the_bot_sends_a_guest_shows_on_the_site(rig: Rig) -> None:
    sent = await rig.bot.send_message(GUEST, "🍀 Бесплатная попытка снова доступна")
    await rig.bot.send_message(TG, "в Telegram")
    assert [c.chat_id for c in rig.telegram.calls if isinstance(c, SendMessage)] == [TG]
    shown = await rig.chat.history(GUEST)
    assert [m["body"]["text"] for m in shown] == ["🍀 Бесплатная попытка снова доступна"]
    assert sent.message_id == shown[0]["id"]


async def test_an_invoice_waits_for_telegram_and_is_sent_there(rig: Rig) -> None:
    await rig.bot.send_invoice(
        GUEST, "Видео", "3 видео", "inv-7", "XTR", [LabeledPrice(label="Видео", amount=50)]
    )
    assert not [c for c in rig.telegram.calls if isinstance(c, SendInvoice)]
    note = (await rig.chat.history(GUEST))[-1]["body"]
    button = note["rows"][0][0]
    assert web_guests.guest_of(TEST_TOKEN, _start(button["url"])) == GUEST

    with rig.chat.hub.collect(GUEST) as ops:
        await Adoption(rig.chat).adopted(rig.bot, GUEST, TG)
    invoices = [c for c in rig.telegram.calls if isinstance(c, SendInvoice)]
    assert [(c.chat_id, c.payload) for c in invoices] == [(TG, "inv-7")]
    assert ops == [{"op": "moved"}]  # never a session of the Telegram account
    assert await rig.chat.history(GUEST) == []
    assert (await rig.chat.history(TG))[-1]["body"] == note
    assert await rig.chat.store.take_waiting(GUEST) is None


async def test_a_stars_invoice_is_paid_in_telegram(rig: Rig) -> None:
    """Only the invoice's owner can pay a Stars link: the guest's button opens the bot instead,
    and the newest invoice screen waits there, with the real link."""
    pay = InlineKeyboardButton(text="⭐ Оплатить", url="https://t.me/$abc")
    back = InlineKeyboardButton(text="Назад", callback_data="back")
    markup = InlineKeyboardMarkup(inline_keyboard=[[pay], [back]])
    await rig.bot.send_message(GUEST, "Счёт: ⭐ 40", reply_markup=markup)
    await rig.bot.send_message(GUEST, "Счёт: ⭐ 50", reply_markup=markup)
    shown = (await rig.chat.history(GUEST))[-1]["body"]
    assert web_guests.guest_of(TEST_TOKEN, _start(shown["rows"][0][0]["url"])) == GUEST
    assert shown["rows"][1][0]["text"] == "Назад"

    await Adoption(rig.chat).adopted(rig.bot, GUEST, TG)
    sent = [c for c in rig.telegram.calls if isinstance(c, SendMessage)]
    assert [(c.chat_id, c.text) for c in sent] == [(TG, "Счёт: ⭐ 50")]
    assert isinstance(sent[0].reply_markup, InlineKeyboardMarkup)
    assert sent[0].reply_markup.inline_keyboard[0][0].url == "https://t.me/$abc"


async def test_a_telegram_user_keeps_the_real_pay_link(rig: Rig) -> None:
    pay = InlineKeyboardButton(text="⭐ Оплатить", url="https://t.me/$abc")
    await rig.bot.send_message(
        TG, "Счёт", reply_markup=InlineKeyboardMarkup(inline_keyboard=[[pay]])
    )
    assert await rig.chat.store.take_waiting(TG) is None


def test_the_site_sends_a_guests_telegram_link_to_telegram() -> None:
    """«Перейти к оплате» of a guest is t.me/<bot>?start=web_…: the site must open Telegram with
    it, not send it to the bot on the site as the guest's own /start."""
    script = (STATIC / "chat.js").read_text(encoding="utf-8")
    own_start = script.split("function ownStart(url) {", 1)[1].split("\n}\n", 1)[0]
    assert 'found[2]?.startsWith("web_")) return null' in own_start
    assert web_guests.PREFIX == "web_"
