"""The one view behind every button of the panel (`a:<section>:<action>:…`).

It is the whole door: the user must be an admin, the section is looked up in the registry
(an unknown one is «скоро»), and what the section leaves waiting for typed text becomes a modal."""

from shop_bot.config import Settings
from shop_bot.discord_ui.admin.fit import finalize
from shop_bot.discord_ui.admin.forms import spec_for
from shop_bot.discord_ui.admin.gate import check, refusal
from shop_bot.discord_ui.admin.registry import ASECTIONS
from shop_bot.discord_ui.admin.runtime import tg_ctx
from shop_bot.discord_ui.ctx import Ctx
from shop_bot.discord_ui.reply import GONE, SOON, Notice, Reply
from shop_bot.discord_ui.views.registry import dview
from shop_bot.handlers.context import Ctx as TgCtx
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.services.errors import Notice as ServiceNotice
from shop_bot.services.i18n import t
from shop_bot.services.render import Rendered

ADM = "adm"


async def _waiting(tg: TgCtx) -> dict | None:
    """The typed input the section asked for, taken out of the admin's state."""
    pending = await tg.get("admin_input")
    if pending:
        await tg.state.set_state(None)
        await tg.put(admin_input=None)
    return dict(pending) if pending else None


async def open_section(tg: TgCtx, data: AdmCb) -> Reply:
    """The answer of the section (the gate is the caller's: `panel_view`)."""
    handler = ASECTIONS.get(data.section)
    if handler is None:
        return Notice(t(SOON))
    try:
        reply = await handler(tg, data)
    except ServiceNotice as notice:
        return Notice(str(notice))
    pending = await _waiting(tg)
    if pending is not None:
        return spec_for(pending) or Notice(t(SOON))
    return finalize(reply) if isinstance(reply, Rendered) else reply


async def answer(ctx: Ctx, config: Settings, data: AdmCb) -> Reply:
    return await open_section(tg_ctx(ctx.uow, config, ctx.user.id), data)


@dview(ADM)
async def panel_view(ctx: Ctx) -> Reply:
    config = await check(ctx)
    if config is None:
        return refusal()
    try:
        data = AdmCb.unpack(ctx.payload)
    except (TypeError, ValueError):
        return Notice(t(GONE))
    return await answer(ctx, config, data)
