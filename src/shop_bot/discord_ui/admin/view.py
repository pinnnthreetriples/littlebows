"""The one view behind every button of the panel (`a:<section>:<action>:…`).

It is the whole door: the user must be an admin, the section is looked up in the registry
(an unknown one is «скоро»), and what the section leaves waiting for typed text becomes a modal."""

from shop_bot.config import Settings
from shop_bot.discord_ui.admin.editor import as_client, edit
from shop_bot.discord_ui.admin.fit import finalize
from shop_bot.discord_ui.admin.forms import spec_for
from shop_bot.discord_ui.admin.gate import check, refusal
from shop_bot.discord_ui.admin.registry import ASECTIONS
from shop_bot.discord_ui.admin.runtime import NEEDS_TELEGRAM, NoTelegram, edit_lang, tg_ctx
from shop_bot.discord_ui.ctx import Ctx
from shop_bot.discord_ui.reply import GONE, SOON, Notice, Reply
from shop_bot.discord_ui.views.registry import dview
from shop_bot.handlers.context import Ctx as TgCtx
from shop_bot.keyboards.callbacks import AdmCb, EditCb
from shop_bot.services.errors import Notice as ServiceNotice
from shop_bot.services.i18n import t, using
from shop_bot.services.render import Rendered

ADM = "adm"


async def _waiting(tg: TgCtx) -> dict | None:
    """The typed input the section asked for, taken out of the admin's state."""
    pending = await tg.get("admin_input")
    if pending:
        await tg.state.set_state(None)
        await tg.put(admin_input=None)
    return dict(pending) if pending else None


async def open_section(tg: TgCtx, data: AdmCb | EditCb) -> Reply:
    """The answer of the section (the gate is the caller's: `panel_view`)."""
    try:
        if isinstance(data, EditCb):  # a button of the screen editor
            reply = await edit(tg, data)
        else:
            handler = ASECTIONS.get(data.section)
            if handler is None:
                return Notice(t(SOON))
            reply = await handler(tg, data)
    except ServiceNotice as notice:
        return Notice(str(notice))
    except NoTelegram:
        return Notice(NEEDS_TELEGRAM)
    pending = await _waiting(tg)
    if pending is not None:
        return spec_for(pending) or Notice(t(SOON))
    return finalize(reply) if isinstance(reply, Rendered) else reply


async def answer(ctx: Ctx, config: Settings, data: AdmCb | EditCb) -> Reply:
    """The panel is in the language the admin edits the shop in, as in Telegram."""
    tg = tg_ctx(ctx.uow, config, ctx.user.id)
    with using(await edit_lang(ctx.uow, ctx.user.id, ctx.lang)):
        if isinstance(data, EditCb) and data.action == "open":
            try:
                return await as_client(ctx, tg, data)
            except ServiceNotice as notice:
                return Notice(str(notice))
        return await open_section(tg, data)


def _unpack(payload: str) -> AdmCb | EditCb:
    try:
        return AdmCb.unpack(payload)
    except (TypeError, ValueError):
        return EditCb.unpack(payload)


@dview(ADM)
async def panel_view(ctx: Ctx) -> Reply:
    config = await check(ctx)
    if config is None:
        return refusal()
    try:
        data = _unpack(ctx.payload)
    except (TypeError, ValueError):
        return Notice(t(GONE))
    return await answer(ctx, config, data)
