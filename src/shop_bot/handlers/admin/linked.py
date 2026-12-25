"""The answers to the message about linked accounts (services/games/linked.py): «Это разные люди»
and «Накрутка», which asks once more and then blocks the accounts the message listed (never an
admin)."""

from shop_bot.handlers.admin.common import adm, panel, section
from shop_bot.handlers.context import Ctx
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.repos.linked import DIFFERENT, FRAUD
from shop_bot.services import admins
from shop_bot.services.errors import Notice
from shop_bot.services.games.linked import SECTION, SHOWN, account_lines, verdict_rows
from shop_bot.services.render import Rendered, Rows
from shop_bot.services.user_admin import set_banned

FRAUD_OK = "fraudok"  # «Да» under the question
SURE = "Заблокировать все эти аккаунты? Они не смогут пользоваться ботом и играми."
STATES = {
    "": "Ждёт вашего решения.",
    DIFFERENT: "✅ Вы ответили: это разные люди. Об этом адресе и устройстве бот больше не напишет.",
    FRAUD: "⛔ Вы ответили: накрутка, аккаунты заблокированы. Разблокировать можно в карточке.",
}


async def group_panel(ctx: Ctx, group_id: int, *, ask: bool = False) -> Rendered:
    """The group; `ask`: with the question before its accounts are blocked."""
    verdict = await ctx.uow.linked.verdict(group_id)
    if verdict is None:
        raise Notice("Такой группы больше нет.")
    accounts = await ctx.uow.linked.accounts(await ctx.uow.linked.members(group_id))
    if ask and not verdict:
        text = f"👥 Связанные аккаунты\n\n{account_lines(accounts)}\n\n{SURE}"
        yes = cb("Да, заблокировать", adm(SECTION, FRAUD_OK, group_id), "danger")
        return panel(text, [[yes], [cb("Нет", adm(SECTION, "item", group_id))]])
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
        admin_ids = await admins.all_ids(ctx.uow, ctx.config)
        for user_id in await ctx.uow.linked.members(group_id):
            user = await ctx.uow.users.get(user_id)
            if user is not None and user_id not in admin_ids:
                await set_banned(ctx.uow, admin_ids, user, True)  # with its row in the journal
                blocked += 1
    await ctx.uow.commit()
    return f"Заблокировано аккаунтов: {blocked}" if verdict == FRAUD else "Понял, это разные люди"


@section(SECTION)
async def linked_section(ctx: Ctx, data: AdmCb) -> Rendered:
    toast = ""
    if data.action in (DIFFERENT, FRAUD_OK):
        verdict = DIFFERENT if data.action == DIFFERENT else FRAUD
        toast = await _decide(ctx, data.item_id, verdict)
    screen = await group_panel(ctx, data.item_id, ask=data.action == FRAUD)
    if toast:
        screen.toast = toast
    return screen
