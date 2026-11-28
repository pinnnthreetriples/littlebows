"""«🔁 Повторяющиеся рассылки» in Discord: making and running the broadcasts the shop sends again
and again by a schedule.

The wizard, the card and the schedule are the Telegram section's (`handlers/admin/repeat*.py`);
what differs is the list (numbered), the typed values (modals: repeat_forms.py) and «Прислать
себе пример», which shows the messages in the panel. A message made here is text (a photo or a
video is a Telegram file), and a message that already has one keeps it when its text changes.
The sending itself is the runner's (`services/repeat`), not the panel's."""

from shop_bot.db.models.repeat import RepeatBroadcast
from shop_bot.discord_ui.admin.fit import finalize
from shop_bot.discord_ui.admin.numbered import has_items, numbered
from shop_bot.discord_ui.admin.registry import asection
from shop_bot.discord_ui.admin.repeat_forms import prefill
from shop_bot.discord_ui.reply import Reply
from shop_bot.handlers.admin.common import SECTIONS, panel
from shop_bot.handlers.admin.repeat_common import broadcast_of, go
from shop_bot.handlers.context import Ctx as TgCtx
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.services import link_buttons
from shop_bot.services.render import BtnSpec, Rendered
from shop_bot.services.repeat import content as texts

SEPARATOR = "\n\n— — —\n\n"


def _openable(buttons: list[BtnSpec]) -> list[BtnSpec]:
    """The buttons of a message that open something: a link or the Mini App; the ones that open
    the shop's screens do nothing in an example."""
    return [b for b in buttons if b.url or b.web_app]


async def preview(tg: TgCtx, broadcast: RepeatBroadcast) -> Rendered:
    """The messages as a person with the admin's language sees them."""
    user = await tg.uow.users.get(tg.user_id)
    lang = user.lang if user else None
    messages = await tg.uow.repeat.messages(broadcast.id)
    blocks, rows = [], []
    for n, message in enumerate(messages, start=1):
        content = texts.content_for(message, lang)
        blocks.append(f"{n}/{len(messages)} {texts.ICONS[content['kind']]} {content['text']}")
        found = link_buttons.rows(message.buttons, tg.config.webapp_url, lang, preview=True)
        rows += [_openable(row) for row in found]
    head = "👁 Так увидит человек:" + ("" if len(messages) == 1 else " сообщения уходят по очереди")
    back = cb("⬅️ Назад", go("item", broadcast.id))
    return panel(f"{head}\n\n{SEPARATOR.join(blocks)}", [*[r for r in rows if r][:3], [back]])


def _fit(reply: Reply) -> Reply:
    if isinstance(reply, Rendered) and has_items(reply, "repeat", "item"):
        return numbered(reply, "repeat", "item")
    return reply


@asection("repeat")
async def repeat(tg: TgCtx, data: AdmCb) -> Reply:
    if data.action in ("test", "rtest"):
        return finalize(await preview(tg, await broadcast_of(tg, data.item_id)))
    reply = await SECTIONS["repeat"](tg, data)
    pending = await tg.get("admin_input")
    if pending:
        await tg.put(admin_input=await prefill(tg, dict(pending)))
    return _fit(reply)
