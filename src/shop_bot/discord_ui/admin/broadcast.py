"""«📣 Рассылка» in Discord: the menu and the one-off broadcast.

The menu, the buttons under the message and the languages are the Telegram section's
(`handlers/admin/broadcast.py`). Its draft there is the admin's own Telegram message, which a
Discord admin does not have, so here the draft is text (a modal: broadcast_forms.py) kept in the
admin's state, with an example shown in the panel. The broadcast goes out through
`messenger.send_screen`, to whoever the audience of the shop's broadcasts is (the Telegram
people today; the audience is the users repository's)."""

import asyncio
import logging
from typing import Any

from shop_bot.discord_ui.admin.fit import finalize
from shop_bot.discord_ui.admin.registry import asection
from shop_bot.discord_ui.admin.runtime import NoTelegram
from shop_bot.discord_ui.reply import Reply
from shop_bot.handlers.admin.broadcast import _draft, draft_panel, menu_panel
from shop_bot.handlers.admin.common import SECTIONS, AdminInput, adm, panel
from shop_bot.handlers.context import Ctx as TgCtx
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.repos.uow import Uow
from shop_bot.services import link_buttons, messenger
from shop_bot.services.broadcast import SEND_DELAY, Report, message_for
from shop_bot.services.errors import Notice as ServiceNotice
from shop_bot.services.i18n import BASE, LANGS
from shop_bot.services.render import Rendered
from shop_bot.services.translate import TranslateError, translate_all

log = logging.getLogger(__name__)
_tasks: set[asyncio.Task] = set()
OLD_HEAD = "Сообщение выше — так его увидят клиенты. Настройте и отправьте."
NEW_HEAD = "Черновик рассылки. Настройте, посмотрите пример и отправьте."


def _body(draft: dict[str, Any]) -> str:
    return f"«{draft['text'][:300]}»"


async def draft_page(tg: TgCtx, draft: dict[str, Any]) -> Rendered:
    """The draft's panel: the Telegram one, with the text itself and a way to see an example."""
    screen = await draft_panel(tg, draft)
    screen.text = screen.text.replace(OLD_HEAD, f"{NEW_HEAD}\n{_body(draft)}")
    screen.rows.insert(0, [cb("👁 Пример", adm("broadcast", "preview"))])
    return finalize(screen)


def _screens(draft: dict[str, Any], lang: str | None, webapp_url: str) -> Rendered:
    """The message a person with this language gets."""
    text = message_for(lang, draft["text"], draft["variants"])
    rows = link_buttons.rows(draft.get("buttons", []), webapp_url, lang)
    return Rendered(text=text, rows=rows)


async def _preview(tg: TgCtx, draft: dict[str, Any]) -> Rendered:
    user = await tg.uow.users.get(tg.user_id)
    shown = _screens(draft, user.lang if user else None, tg.config.webapp_url)
    rows = [[b for b in row if b.url or b.web_app] for row in shown.rows]
    back = cb("⬅️ К рассылке", adm("broadcast", "draft"))
    return panel(f"👁 Так увидит человек:\n\n{shown.text}", [*[r for r in rows if r], [back]])


async def _auto(tg: TgCtx, draft: dict[str, Any]) -> Rendered:
    """A text in every language that has none yet: the machine translation of the main one."""
    todo = [code for code in LANGS if code != BASE and code not in draft["variants"]]
    if not todo or not tg.config.auto_translate:
        raise ServiceNotice("Переводить нечего: все языки заполнены или автоперевод выключен.")
    try:
        found = await translate_all(draft["text"], None, config=tg.config, langs=todo)
    except TranslateError as error:
        raise ServiceNotice("Переводчик сейчас недоступен, попробуйте позже.") from error
    draft["variants"] = draft["variants"] | {code: item["text"] for code, item in found.items()}
    await tg.put(broadcast=draft)
    return await draft_page(tg, draft)


async def _blocked(tg: TgCtx, report: Report) -> None:
    if tg.maker is not None and report.blocked:
        async with tg.maker() as session:
            uow = Uow(session)
            await uow.users.mark_blocked(report.blocked)
            await uow.commit()


async def _deliver(tg: TgCtx, user_id: int, screen: Rendered, report: Report) -> None:
    try:
        try:
            await messenger.send_screen(tg.bot, user_id, screen)
        except messenger.RetryLater as wait:
            await asyncio.sleep(wait.retry_after)
            await messenger.send_screen(tg.bot, user_id, screen)
        report.delivered += 1
    except messenger.Unreachable:
        report.blocked.append(user_id)
    except (messenger.MessengerError, NoTelegram) as error:
        log.warning("Broadcast to %s failed: %s", user_id, error)
        report.failed += 1


async def _run(tg: TgCtx, draft: dict[str, Any], people: list[tuple[int, str | None]]) -> None:
    report = Report()
    for user_id, lang in people:
        await _deliver(tg, user_id, _screens(draft, lang, tg.config.webapp_url), report)
        await asyncio.sleep(SEND_DELAY)
    await _blocked(tg, report)
    await messenger.send_text(tg.bot, tg.user_id, report.text())


async def _send(tg: TgCtx, draft: dict[str, Any]) -> Rendered:
    people = await tg.uow.users.audience_langs()
    await tg.put(broadcast=None)
    task = asyncio.create_task(_run(tg, draft, people))
    _tasks.add(task)
    task.add_done_callback(_tasks.discard)
    done = [[cb("⬅️ К рассылке", adm("broadcast"))]]
    return panel("Рассылка запущена. Пришлю отчёт сообщением, когда закончу.", done)


async def _ask_message(tg: TgCtx) -> Rendered:
    await tg.state.set_state(AdminInput.value)
    await tg.put(admin_input={"kind": "broadcast_msg"})
    return panel("", [])


@asection("broadcast")
async def broadcast(tg: TgCtx, data: AdmCb) -> Reply:
    if data.action == "list":
        return await menu_panel(tg, data)
    if data.action == "new":
        return await _ask_message(tg)
    draft = await _draft(tg)
    match data.action:
        case "cancel":
            await tg.put(broadcast=None)
            return await menu_panel(tg, AdmCb(section="broadcast"))
        case "send":
            return await _send(tg, draft)
        case "auto":
            return await _auto(tg, draft)
        case "preview":
            return await _preview(tg, draft)
    reply = await SECTIONS["broadcast"](tg, data)
    if isinstance(reply, Rendered) and reply.text.startswith("Сообщение выше"):
        return await draft_page(tg, draft)
    return reply
