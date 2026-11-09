"""The buttons under a message of a repeating broadcast: the list of ready ones, an own link."""

from shop_bot.db.models.repeat import RepeatBroadcast, RepeatMessage
from shop_bot.handlers.admin.link_picker import OWN_PROMPT, picker
from shop_bot.handlers.admin.repeat_common import Handler, ask, go, message_of
from shop_bot.handlers.context import Ctx
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.services import link_buttons
from shop_bot.services.render import Rendered


def links_screen(ctx: Ctx, broadcast: RepeatBroadcast, message: RepeatMessage) -> Rendered:
    mid = str(message.id)

    def pick(key: str) -> str:
        return go("pick", broadcast.id, f"{mid}-{key}")

    own, done = go("own", broadcast.id, mid), go("msg", broadcast.id, mid)
    return picker(message.buttons, ctx.config.webapp_url, pick, own, done)


async def _links(ctx: Ctx, broadcast: RepeatBroadcast, data: AdmCb) -> Rendered:
    return links_screen(ctx, broadcast, await message_of(ctx, broadcast, data.value))


async def _pick(ctx: Ctx, broadcast: RepeatBroadcast, data: AdmCb) -> Rendered:
    """A tap on a button of the list: it is added, or removed when it was chosen."""
    message = await message_of(ctx, broadcast, data.value)
    message.buttons = link_buttons.toggle(message.buttons, data.value.partition("-")[2])
    return links_screen(ctx, broadcast, message)


async def _own(ctx: Ctx, broadcast: RepeatBroadcast, data: AdmCb) -> Rendered:
    message = await message_of(ctx, broadcast, data.value)
    back = go("links", broadcast.id, str(message.id))
    return await ask(
        ctx, "repeat_links", OWN_PROMPT, back, item_id=broadcast.id, message_id=message.id
    )


ACTIONS: dict[str, Handler] = {"links": _links, "pick": _pick, "own": _own}
