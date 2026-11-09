"""«🔁 Повторяющиеся рассылки»: the section's entry point; its screens live in repeat_*.py."""

from shop_bot.db.models.repeat import RepeatBroadcast
from shop_bot.handlers.admin import (
    repeat_card,
    repeat_extras,
    repeat_links,
    repeat_msgs,
    repeat_when,
    repeat_wizard,
)
from shop_bot.handlers.admin.common import section
from shop_bot.handlers.admin.repeat_common import Handler, broadcast_of
from shop_bot.handlers.context import Ctx
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.services.render import Rendered

ACTIONS: dict[str, Handler] = {
    **repeat_card.ACTIONS,
    **repeat_msgs.ACTIONS,
    **repeat_links.ACTIONS,
    **repeat_when.ACTIONS,
    **repeat_extras.ACTIONS,
    **repeat_wizard.ACTIONS,
}


async def open_panel(ctx: Ctx, broadcast: RepeatBroadcast) -> Rendered:
    """A broadcast from the list: its card, or the step of the wizard it was left on."""
    if broadcast.step:
        return await repeat_wizard.step_panel(ctx, broadcast)
    return await repeat_card.card_panel(ctx, broadcast)


@section("repeat")
async def repeat_section(ctx: Ctx, data: AdmCb) -> Rendered:
    if data.action == "list":
        return await repeat_card.list_panel(ctx)
    if data.action == "new":
        return await repeat_wizard.start(ctx)
    broadcast = await broadcast_of(ctx, data.item_id)
    if data.action == "item":
        return await open_panel(ctx, broadcast)
    handler = ACTIONS.get(data.action)
    return await handler(ctx, broadcast, data) if handler else await open_panel(ctx, broadcast)
