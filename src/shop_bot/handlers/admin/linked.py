"""The answers to the message about linked accounts (services/games/linked.py): «Это разные люди»
and «Накрутка», which blocks the accounts the message listed (never an admin)."""

from shop_bot.handlers.admin.common import adm, panel, section
from shop_bot.handlers.context import Ctx
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.repos.linked import DIFFERENT, FRAUD
from shop_bot.services import admins
from shop_bot.services.errors import Notice
from shop_bot.services.games.linked import SECTION, SHOWN, account_lines, verdict_rows
from shop_bot.services.render import Rendered, Rows

STATES = {
    "": "Ждёт вашего решения.",
    DIFFERENT: "✅ Вы ответили: это разные люди. Об этом адресе и устройстве бот больше не напишет.",
    FRAUD: "⛔ Вы ответили: накрутка, аккаунты заблокированы. Разблокировать можно в карточке.",
}


async def group_panel(ctx: Ctx, group_id: int) -> Rendered:
    verdict = await ctx.uow.linked.verdict(group_id)
    if verdict is None:
        raise Notice("Такой группы больше нет.")
    accounts = await ctx.uow.linked.accounts(await ctx.uow.linked.members(group_id))
    rows: Rows = [] if verdict else verdict_rows(group_id)
    rows += [
        [cb(f"👤 {f'@{a.username}' if a.username else a.user_id}", adm("users", "card", a.user_id))]
        for a in accounts[:SHOWN]
    ]
    text = f"👥 Связанные аккаунты\n{STATES[verdict]}\n\n{account_lines(accounts)}"
    return panel(text, rows)


async def _decide(ctx: Ctx, group_id: int, verdict: str) -> str:
    if not await ctx.uow.linked.decide(group_id, verdict):
        return "По этой группе уже ответили."
    blocked = 0
    if verdict == FRAUD:
        for user_id in await ctx.uow.linked.members(group_id):
            if not await admins.is_admin(ctx.uow, ctx.config, user_id):
                await ctx.uow.users.set_banned(user_id, True)
                blocked += 1
    await ctx.uow.commit()
    return f"Заблокировано аккаунтов: {blocked}" if verdict == FRAUD else "Понял, это разные люди"


@section(SECTION)
async def linked_section(ctx: Ctx, data: AdmCb) -> Rendered:
    toast = ""
    if data.action in (DIFFERENT, FRAUD):
        toast = await _decide(ctx, data.item_id, data.action)
    screen = await group_panel(ctx, data.item_id)
    if toast:
        screen.toast = toast
    return screen
