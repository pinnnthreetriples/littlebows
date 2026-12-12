from typing import Any

from shop_bot.services.identity import GUEST_MIN
from shop_bot.webchat.updates import person
from tests.handlers.harness import ADMIN_ID
from tests.webchat.conftest import WEB_USER, Web


def _messages(ops: list[dict[str, Any]]) -> list[dict[str, Any]]:
    return [op for op in ops if op["op"] == "msg"]


def _button(ops: list[dict[str, Any]], label: str) -> tuple[int, str]:
    for op in reversed(_messages(ops)):
        for row in op["body"]["rows"]:
            for button in row:
                if button["text"] == label and "data" in button:
                    return op["id"], button["data"]
    raise AssertionError(f"no button {label!r}")


async def test_start_shows_the_language_picker_on_the_page_not_in_telegram(web: Web) -> None:
    ops = await web.driver.say(web.user(), "/start")
    shown = _messages(ops)
    assert shown[0]["body"]["out"] is False and shown[0]["body"]["text"] == "/start"
    assert any("🇷🇺 Русский" in str(op["body"]["rows"]) for op in shown)
    sent = [type(c).__name__ for c in web.telegram.calls]
    assert not [name for name in sent if name.startswith(("Send", "Edit", "Delete"))], sent


async def test_a_press_answers_on_the_same_page(web: Web) -> None:
    ops = await web.driver.say(web.user(), "/start")
    message_id, data = _button(ops, "🇷🇺 Русский")
    after = await web.driver.press(web.user(), message_id, data)
    assert after is not None
    assert _messages(after), after
    assert await web.chat.store.keyboard(WEB_USER) or any(op["op"] == "kb" for op in after)


async def test_a_button_the_message_does_not_have_is_refused(web: Web) -> None:
    ops = await web.driver.say(web.user(), "/start")
    message_id, _ = _button(ops, "🇷🇺 Русский")
    assert await web.driver.press(web.user(), message_id, "n:admin") is None
    assert await web.driver.press(web.user(), 999_999, "n:main") is None


async def test_an_admin_sees_the_shop_as_a_buyer_on_the_web(web: Web) -> None:
    admin = web.user(ADMIN_ID)
    await web.driver.say(admin, "/start")
    ops = await web.driver.say(admin, "/admin")
    shown = [str(op["body"]) for op in _messages(ops)]
    assert len(shown) > 1  # the typed /admin and the bot's answer to a buyer
    assert not any("Выберите раздел." in body for body in shown), shown


async def test_a_failing_handler_ends_in_a_toast(web: Web, monkeypatch) -> None:
    async def broken(*_args: Any, **_kwargs: Any) -> None:
        raise RuntimeError("boom")

    monkeypatch.setattr(web.driver.dp, "feed_update", broken)
    ops = await web.driver.say(web.user(), "привет")
    assert ops[-1] == {
        "op": "toast",
        "text": "Что-то пошло не так, попробуйте ещё раз",
        "alert": False,
    }
    assert await web.driver.say(web.user(), "   ") == []


async def test_a_site_guest_is_called_anon_from_the_site(web: Web) -> None:
    """A site guest has no name: texts call them «Анон с сайта», never «·»."""
    guest = person(GUEST_MIN + 7, "", None, "ru")
    assert guest.first_name == "Анон с сайта"
    ops = await web.driver.say(guest, "/start")
    message_id, data = _button(ops, "🇷🇺 Русский")
    after = await web.driver.press(guest, message_id, data) or []
    texts = [op["body"]["text"] for op in _messages(after)]
    assert any(text.startswith("👋 Привет, Анон с сайта!") for text in texts), texts
    assert not any("·" in text for text in texts), texts


async def test_a_site_guest_reads_their_name_and_the_menu_note_in_their_language(web: Web) -> None:
    guest = person(GUEST_MIN + 8, "", None, "en")
    ops = await web.driver.say(guest, "/start")
    message_id, data = _button(ops, "🇬🇧 English")
    after = await web.driver.press(guest, message_id, data) or []
    texts = [op["body"]["text"] for op in _messages(after)]
    assert any(text.startswith("👋 Hi, Anon from the site!") for text in texts), texts
    assert "⌨️ Menu — use the buttons below." in texts, texts
    assert not any("Анон" in text or "Меню" in text for text in texts), texts
