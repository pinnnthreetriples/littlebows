from aiogram.methods import EditMessageText, SendMessage, SendRichMessage

from tests.handlers.harness import Chatter


def _edits_and_sends(chat: Chatter, since: int) -> tuple[int, int]:
    calls = chat.session.calls[since:]
    return (
        sum(isinstance(c, EditMessageText) for c in calls),
        sum(isinstance(c, SendMessage | SendRichMessage) for c in calls),
    )


async def test_commands_send_a_new_screen_instead_of_editing_the_old_one(admin: Chatter) -> None:
    """A user who cleared the chat on their side must still get the screen back."""
    admin.auto_lang = None  # the auto language tap edits the screen by design
    await admin.say("/start")
    for command in ("/start", "/admin"):
        before = len(admin.session.calls)
        await admin.say(command)
        edits, sends = _edits_and_sends(admin, before)
        assert sends >= 1, command
        assert edits == 0, command
