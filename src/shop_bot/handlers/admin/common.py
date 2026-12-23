import logging
from collections.abc import Awaitable, Callable
from contextlib import suppress
from typing import Any

from aiogram.exceptions import TelegramAPIError
from aiogram.fsm.state import State, StatesGroup
from aiogram.types import CallbackQuery, Message

from shop_bot.handlers.context import Ctx, make_ctx
from shop_bot.handlers.ui import reply_hint, send, show
from shop_bot.keyboards.builder import admin_colored, cb
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.services import admin_journal, admins, main_only
from shop_bot.services.errors import Notice
from shop_bot.services.live_screen import SLOTS
from shop_bot.services.render import BtnSpec, Rendered, Rows

logger = logging.getLogger(__name__)
InputHandler = Callable[[Message, Ctx, dict[str, Any]], Awaitable[None]]
INPUTS: dict[str, InputHandler] = {}
SectionHandler = Callable[[Ctx, AdmCb], Awaitable[Rendered]]
SECTIONS: dict[str, SectionHandler] = {}


COPY_HINT = "Текущий текст — в сообщении выше: зажмите его, скопируйте, исправьте и пришлите."


class AdminInput(StatesGroup):
    value = State()


async def admin_only(_event: object, is_admin: bool) -> bool:
    return is_admin


def on_input(kind: str) -> Callable[[InputHandler], InputHandler]:
    def register(func: InputHandler) -> InputHandler:
        INPUTS[kind] = func
        return func

    return register


def section(name: str) -> Callable[[SectionHandler], SectionHandler]:
    def register(func: SectionHandler) -> SectionHandler:
        SECTIONS[name] = func
        return func

    return register


def adm(
    section: str, action: str = "list", item_id: int = 0, page: int = 1, value: str = ""
) -> str:
    return AdmCb(section=section, action=action, item_id=item_id, page=page, value=value).pack()


def home() -> str:
    return adm("menu")


def back(section: str = "menu", action: str = "list", item_id: int = 0) -> list[BtnSpec]:
    return [cb("⬅️ Назад", adm(section, action, item_id))]


HOME_LABEL = "🏠 Админка"


def _with_home(rows: Rows) -> Rows:
    """Every admin screen can get back to the panel: «🏠 Админка» joins the last row when that
    is a single «⬅️ …» button, otherwise it is a row of its own. Questions (they have «Отмена»)
    and screens that already link to the panel are left alone."""
    buttons = [b for row in rows for b in row]
    if any(b.callback == home() or b.text.startswith("Отмена") for b in buttons):
        return rows
    button = cb(HOME_LABEL, home())
    if rows and len(rows[-1]) == 1 and rows[-1][0].text.startswith("⬅️"):
        return [*rows[:-1], [rows[-1][0], button]]
    return [*rows, [button]]


def panel(text: str, rows: Rows, *, top: bool = False) -> Rendered:
    """An admin screen; `top` is the panel's own main menu, the one place without «🏠 Админка»."""
    return Rendered(text=text, rows=admin_colored(rows if top else _with_home(rows)))


async def expect(
    event: CallbackQuery,
    ctx: Ctx,
    kind: str,
    prompt: str,
    cancel: str,
    extra: Rows | None = None,
    current: Rendered | None = None,
    **payload: Any,
) -> None:
    await ctx.state.set_state(AdminInput.value)
    await ctx.put(admin_input={"kind": kind, "cancel": cancel, **payload})
    screen = panel(prompt, [*(extra or []), [cb("Отмена", cancel)]])
    await send_copy(ctx, screen, current)
    await show(event, screen, ctx)
    await attach_copy(ctx)


async def send_copy(ctx: Ctx, prompt: Rendered, current: Rendered | None) -> None:
    """Bots cannot prefill the input field, so the current text comes as a message to copy.
    The prompt is shown after it, so the copy joins the screen only once that is on
    (attach_copy); finish_input removes it."""
    if current is None or not current.text:
        return
    message = await send(ctx.bot, ctx.user_id, current)
    await ctx.put(copy_message_id=message.message_id)
    prompt.text = f"{COPY_HINT}\n\n{prompt.text}"
    prompt.fresh = True


async def attach_copy(ctx: Ctx) -> None:
    """Makes the copy a companion of the prompt just shown: it stays while the admin types
    and leaves with the next screen."""
    copy_id = await ctx.get("copy_message_id")
    if copy_id:
        await SLOTS.add(ctx.user_id, int(copy_id))


async def handle_input(message: Message, **data: Any) -> None:
    ctx = make_ctx(message, data)
    payload = dict(await ctx.get("admin_input") or {})
    handler = INPUTS.get(str(payload.get("kind")))
    if handler is None:
        await ctx.state.set_state(None)
        return
    admin_journal.watch(ctx.uow, ctx.user_id)
    refusal = main_only.of_input(payload)
    if refusal and not admins.is_main(ctx.config, ctx.user_id):
        logger.info("Admin %s was refused the input %s", ctx.user_id, payload.get("kind"))
        await finish_input(ctx)  # they cannot answer it: the question is over
        await _hint(message, ctx, refusal)
        return
    try:
        await handler(message, ctx, payload)
    except Notice as notice:
        await _hint(message, ctx, f"{notice}\nПопробуйте ещё раз или нажмите «Отмена».")
        return
    except ValueError:
        await _hint(message, ctx, "Не получилось разобрать значение. Попробуйте ещё раз.")
        return
    except TelegramAPIError as error:
        logger.warning("Admin input %s failed: %s", payload.get("kind"), error)
        await finish_input(ctx)
        await _hint(
            message,
            ctx,
            f"Изменение сохранено, но Telegram не принял ответ: {error.message}\n"
            "Откройте /admin, чтобы продолжить.",
        )


async def _hint(message: Message, ctx: Ctx, text: str) -> None:
    await ctx.uow.commit()  # before Telegram is asked, as in `show`
    await reply_hint(message, text)


async def finish_input(ctx: Ctx) -> None:
    await ctx.state.set_state(None)
    copy_id = await ctx.get("copy_message_id")
    await ctx.put(admin_input=None, copy_message_id=None)
    if copy_id:
        with suppress(TelegramAPIError):
            await ctx.bot.delete_message(ctx.user_id, copy_id)


async def reply_panel(message: Message, ctx: Ctx, screen: Rendered) -> None:
    await show(message, screen, ctx)
