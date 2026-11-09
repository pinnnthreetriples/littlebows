"""Shared parts of the «🔁 Повторяющиеся рассылки» screens: callbacks, lookups, questions, steps."""

from collections.abc import Awaitable, Callable

from shop_bot.db.models.repeat import STEPS, RepeatBroadcast, RepeatMessage
from shop_bot.handlers.admin.common import AdminInput, adm, panel
from shop_bot.handlers.context import Ctx
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.services.errors import Notice
from shop_bot.services.render import Rendered, Rows

Handler = Callable[[Ctx, RepeatBroadcast, AdmCb], Awaitable[Rendered]]
NEXT_LABELS = {
    1: "Дальше: когда слать →",
    2: "Дальше: дополнительно →",
    3: "Дальше: проверка →",
}


def go(action: str, broadcast_id: int = 0, value: str = "") -> str:
    return adm("repeat", action, broadcast_id, value=value)


async def broadcast_of(ctx: Ctx, broadcast_id: int) -> RepeatBroadcast:
    broadcast = await ctx.uow.repeat.get(broadcast_id)
    if broadcast is None:
        raise Notice("Рассылка не найдена: возможно, её уже удалили.")
    return broadcast


async def message_of(ctx: Ctx, broadcast: RepeatBroadcast, raw: str) -> RepeatMessage:
    """The message named in a button's value («12» or «12-de»)."""
    head = raw.split("-")[0]
    message = await ctx.uow.repeat.message(int(head)) if head.isdigit() else None
    if message is None or message.broadcast_id != broadcast.id:
        raise Notice("Сообщение не найдено.")
    return message


async def ask(ctx: Ctx, kind: str, prompt: str, back: str, **payload: str | int) -> Rendered:
    """A question: the admin's next message is the answer, handled by `on_input(kind)`."""
    await ctx.state.set_state(AdminInput.value)
    await ctx.put(admin_input={"kind": kind, **payload})
    return panel(prompt, [[cb("Отмена", back)]])


def head(broadcast: RepeatBroadcast, step: int, title: str) -> str:
    """The title of a screen; in the wizard it also says which step of four it is."""
    if broadcast.step == step:
        return f"Шаг {step} из {STEPS} · {title}\n\n"
    return f"{title} · «{broadcast.title}»\n\n"


def footer(broadcast: RepeatBroadcast, step: int, back: str) -> Rows:
    """The bottom rows of a step's screen: «Дальше» and «Отмена» in the wizard, else «Назад»."""
    if broadcast.step != step:
        return [[cb("⬅️ Назад", back)]]
    rows: Rows = [[cb(NEXT_LABELS[step], go("next", broadcast.id), "success")]]
    low = [cb("Отмена", go("cancel", broadcast.id))]
    return [*rows, [cb("⬅️ Назад", go("prev", broadcast.id)), *low] if step > 1 else low]


def draft_note(broadcast: RepeatBroadcast) -> str:
    return "Отмена удалит эту рассылку: она ещё не сохранена.\n\n" if broadcast.step else ""
