"""The sections of the panel that work in Discord: the menu, statistics, users, promo codes
and the admins.

The statistics, the promo code card and its wizard are the Telegram section handlers
themselves (same numbers, same texts): they only build a screen. What differs is a list with a
button per line (it does not fit a Discord message: lists.py) and what asks for typed text
(a modal, forms.py). The sections of the other packages are not registered: «скоро»."""

from shop_bot.discord_ui.admin.lists import admins_list, promos_list, users_list
from shop_bot.discord_ui.admin.registry import ASECTIONS, asection
from shop_bot.discord_ui.admin.runtime import has_bot
from shop_bot.discord_ui.reply import Reply
from shop_bot.handlers.admin.common import SECTIONS, AdminInput, adm, panel
from shop_bot.handlers.admin.menu import MENU, summary
from shop_bot.handlers.admin.promos import wizard_cb
from shop_bot.handlers.admin.team import _confirm as confirm_removal
from shop_bot.handlers.context import Ctx as TgCtx
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import AdmCb, NavCb
from shop_bot.services import admins
from shop_bot.services.commands import take_admin_commands
from shop_bot.services.errors import Notice as ServiceNotice
from shop_bot.services.identity import is_discord

# The Telegram handlers used as they are.
SHARED = (
    "stats",
    "st_cash",
    "st_vid",
    "st_game",
    "st_new",
    "st_act",
    "st_promo",
    "order",
)
for _name in SHARED:
    ASECTIONS[_name] = SECTIONS[_name]


@asection("menu")
async def menu(tg: TgCtx, _data: AdmCb) -> Reply:
    """The panel's menu with the Telegram texts. Settings are not here yet, so the admins are
    one button of the menu (in Telegram they are inside the settings)."""
    rows = [[cb(label, adm(name)) for label, name in row] for row in MENU]
    if admins.is_main(tg.config, tg.user_id):
        rows[-1].append(cb("👮 Админы", adm("admins")))
    rows[-1].append(cb("🏠 Открыть магазин", NavCb(key="main").pack(), "primary"))
    return panel(await summary(tg), rows, top=True)


@asection("users")
async def users(tg: TgCtx, data: AdmCb) -> Reply:
    if data.action == "list":
        return await users_list(tg, data.page)
    if data.action == "ban" and await admins.is_admin(tg.uow, tg.config, data.item_id):
        # Telegram's own check knows only the Telegram admins: a blocked Discord admin
        # would be shut out of the shop and the panel alike.
        raise ServiceNotice("Админа заблокировать нельзя.")
    return await SECTIONS["users"](tg, data)


@asection("promo")
async def promo(tg: TgCtx, data: AdmCb) -> Reply:
    if data.action in ("act", "off"):
        return await promos_list(tg, data.action, data.page)
    return await SECTIONS["promo"](tg, data)


@asection("promow")
async def promo_wizard(tg: TgCtx, data: AdmCb) -> Reply:
    """The wizard. Its first question takes the code by typing or by «🎲»: here typing is a
    button that opens the form (the Telegram wizard just waits for a message)."""
    if data.action == "ask" and data.value == "code":
        await tg.state.set_state(AdminInput.value)
        await tg.put(admin_input={"kind": "promo_field", "field": "code", "item_id": 0})
        return panel("", [])
    screen = await SECTIONS["promow"](tg, data)
    waiting = await tg.get("admin_input")
    if waiting and waiting.get("field") == "code" and data.action in ("new", "step"):
        await tg.state.set_state(None)
        await tg.put(admin_input=None)
        screen.rows[0].append(cb("✏️ Свой код", wizard_cb("ask", 0, "code")))
    return screen


@asection("admins")
async def team(tg: TgCtx, data: AdmCb) -> Reply:
    admins.require_main(tg.config, tg.user_id)
    if data.action == "add":
        return await SECTIONS["admins"](tg, data)
    if data.action == "del":
        return await confirm_removal(tg, data.item_id)
    if data.action == "delok":
        await admins.remove(tg.uow, tg.config, tg.user_id, data.item_id)
        if not is_discord(data.item_id) and has_bot():
            await take_admin_commands(tg.bot, data.item_id)
        note = "🗑 Админ убран: у него больше нет доступа к админке."
        return await admins_list(tg, 1, note)
    return await admins_list(tg, data.page)
