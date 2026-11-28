"""What the Telegram panel asked as a typed message, Discord asks as a modal.

A Telegram section that needs a typed value (`ask(...)`, the promo wizard) leaves a pending
input in the admin's state. `view.py` turns it into the `ModalSpec` built here and the click
opens the form; the submit comes to the `@dmodal("adm.<kind>")` handler below, with the id of
the user or promo code it is about as `arg`. Every handler checks the admin first."""

import logging
import re
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from typing import Any

from aiogram.exceptions import TelegramAPIError

from shop_bot.discord_ui.admin.fit import finalize
from shop_bot.discord_ui.admin.gate import check, refusal
from shop_bot.discord_ui.admin.lists import admins_list
from shop_bot.discord_ui.admin.runtime import NEEDS_TELEGRAM, NoTelegram, edit_lang, has_bot, tg_ctx
from shop_bot.discord_ui.ctx import Ctx
from shop_bot.discord_ui.reply import ModalInput, ModalSpec, Notice, Reply
from shop_bot.discord_ui.views.registry import dmodal
from shop_bot.handlers.admin.game_ask import parse_videos
from shop_bot.handlers.admin.promo_steps import typed
from shop_bot.handlers.admin.promo_wizard import _after as after_field
from shop_bot.handlers.admin.promo_wizard import _store as store_field
from shop_bot.handlers.admin.settings import BY_KEY
from shop_bot.handlers.admin.team import _name as admin_name
from shop_bot.handlers.admin.user_inputs import TRIES_MAX
from shop_bot.handlers.admin.users import card_panel, get_user
from shop_bot.handlers.context import Ctx as TgCtx
from shop_bot.services import admins
from shop_bot.services.commands import give_admin_commands
from shop_bot.services.errors import Notice as ServiceNotice
from shop_bot.services.games.deliver import send_prize
from shop_bot.services.i18n import using
from shop_bot.services.identity import is_discord
from shop_bot.services.looks import LOOKS
from shop_bot.services.notify import to_client
from shop_bot.services.user_admin import give_tries, give_videos

log = logging.getLogger(__name__)

PREFIX = "adm."
RETRY = "Попробуйте ещё раз."
MENTION = re.compile(r"^<@!?(\d+)>$")
LOOK_SLOTS = 100  # a look's arg is screen id * LOOK_SLOTS + its place in LOOKS


@dataclass(frozen=True)
class Form:
    title: str
    label: str
    placeholder: str
    paragraph: bool = False  # a multi-line box
    length: int = 64
    required: bool = True
    arg_key: str = ""  # the pending value the modal carries as its arg
    also: tuple[tuple[str, str, str], ...] = ()  # more one-line fields: (key, label, placeholder)


FORMS = {
    "user_find": Form("Найти пользователя", "ID или @тег", "123456789 или @name"),
    "user_videos": Form("Выдать видео", "Сколько видео выдать", "число, например 3"),
    "user_tries": Form("Выдать попытки", "Сколько попыток выдать", "число, например 5"),
    "admin_add": Form("Новый админ", "ID или @тег", "он должен хотя бы раз открыть магазин"),
    "promo_field.code": Form(
        "Промокод", "Код", "3–32 знака: буквы, цифры, - и _", arg_key="item_id"
    ),
    "promo_field.percent": Form(
        "Скидка", "Процент скидки", "целое число от 1 до 100", arg_key="item_id"
    ),
    "promo_field.uses": Form("Использований", "Сколько раз всего", "число от 1", arg_key="item_id"),
    "promo_field.expiry": Form(
        "Срок действия", "Дата окончания", "например 31.12.2026", arg_key="item_id"
    ),
    "screen_text": Form(
        "Текст экрана",
        "Новый текст",
        "«-» — без текста. Форматирование Telegram при правке сбрасывается",
        paragraph=True,
        length=4000,
    ),
    "button_text": Form("Текст кнопки", "Надпись, до 64 знаков", "«-» — только иконка"),
    "button_url": Form("Ссылка кнопки", "Ссылка", "https://…, t.me/… или @username", length=200),
    "look_text": Form("Текст кнопки", "Надпись, до 64 знаков", "«-» — вернуть стандартную"),
    "setting": Form("Настройка", "Новое значение", "", paragraph=True, length=512, required=False),
    "cloud_login": Form(
        "Облако Mail.ru", "Логин", "полный адрес, например shop@mail.ru", length=100
    ),
    "cloud_password": Form("Облако Mail.ru", "Пароль для внешних приложений", "", length=200),
}


def long_form(title: str, label: str, placeholder: str = "", *, arg_key: str = "") -> Form:
    """A form with one multi-line box, as long as a modal allows."""
    return Form(title, label, placeholder, paragraph=True, length=4000, arg_key=arg_key)


# A kind that is several forms by one of its values: the wizard's step, a price setting.
SPLIT = {"promo_field": "field"}


def _arg(kind: str, pending: dict[str, Any]) -> int:
    """The one number a modal carries: what its submit is about."""
    if "arg" in pending:
        return int(pending["arg"])
    if kind in FORMS and FORMS[kind].arg_key:
        return int(pending[FORMS[kind].arg_key])
    if kind in ("user_videos", "user_tries"):
        return int(pending["user_id"])
    if kind == "look_text":  # the screen it was opened from and the look's place in LOOKS
        return int(pending.get("screen_id") or 0) * LOOK_SLOTS + list(LOOKS).index(pending["key"])
    if kind == "setting":
        return list(BY_KEY).index(pending["key"])
    return 0


def spec_for(pending: dict[str, Any]) -> ModalSpec | None:
    """The modal that asks what the panel waits for; None for an input Discord has no form for."""
    kind = str(pending.get("kind"))
    if kind in SPLIT:
        kind = f"{kind}.{pending.get(SPLIT[kind])}"
    form = FORMS.get(kind)
    if form is None:
        return None
    shown = pending.get("default")
    field_input = ModalInput(
        "value",
        form.label,
        form.placeholder or None,
        max_length=form.length,
        paragraph=form.paragraph,
        required=form.required,
        default=str(shown) if shown else None,
    )
    more = tuple(ModalInput(key, label, hint, max_length=64) for key, label, hint in form.also)
    title = str(pending.get("title") or form.title)
    return ModalSpec(title, PREFIX + kind, (field_input, *more), _arg(kind, pending))


def _found(text: str) -> str:
    mention = MENTION.match(text.strip())
    return mention.group(1) if mention else text


Work = Callable[[TgCtx, int, str], Awaitable[Reply]]
Handler = Callable[[Ctx, dict[str, str]], Awaitable[Reply]]
ManyWork = Callable[[TgCtx, int, dict[str, str]], Awaitable[Reply]]


def form_many(kind: str) -> Callable[[ManyWork], Handler]:
    """Registers `work(tg, arg, {field: typed text})` as the handler of a modal of several
    fields, behind the gate. The main field is «value»."""

    def register(work: ManyWork) -> Handler:
        async def handler(ctx: Ctx, values: dict[str, str]) -> Reply:
            config = await check(ctx)
            if config is None:
                return refusal()
            tg = tg_ctx(ctx.uow, config, ctx.user.id)
            typed = {key: text.strip() for key, text in values.items()}
            try:
                with using(await edit_lang(ctx.uow, ctx.user.id, ctx.lang)):
                    return await work(tg, ctx.arg, typed)
            except ServiceNotice as notice:
                return Notice(f"{notice}\n{RETRY}")
            except ValueError:
                return Notice(f"Не получилось разобрать значение. {RETRY}")
            except NoTelegram:
                return Notice(NEEDS_TELEGRAM)

        dmodal(PREFIX + kind)(handler)
        return handler

    return register


def form(kind: str) -> Callable[[Work], Handler]:
    """Registers `work(tg, arg, typed text)` as the handler of the modal, behind the gate."""

    def register(work: Work) -> Handler:
        async def many(tg: TgCtx, arg: int, values: dict[str, str]) -> Reply:
            return await work(tg, arg, values.get("value", ""))

        return form_many(kind)(many)

    return register


@form("user_find")
async def on_find(tg: TgCtx, _arg: int, text: str) -> Reply:
    user = await tg.uow.users.find(_found(text))
    if user is None:
        raise ServiceNotice("Не нашёл такого пользователя. Он должен хотя бы раз открыть магазин.")
    return finalize(await card_panel(tg, user))


@form("user_videos")
async def on_videos(tg: TgCtx, arg: int, text: str) -> Reply:
    user = await get_user(tg, arg)
    count = parse_videos(text, minimum=1)
    order = await give_videos(tg.uow, user.id, count)
    await tg.uow.commit()  # the videos are the user's before they are sent
    if tg.maker is not None:
        await send_prize(tg.bot, tg.maker, order.id)
    note = f"🎬 Выдано видео: {len(order.content.splitlines())}. Они отправлены в чат."
    return finalize(await card_panel(tg, user, note))


@form("user_tries")
async def on_tries(tg: TgCtx, arg: int, text: str) -> Reply:
    user = await get_user(tg, arg)
    if not text.isdigit() or not 1 <= int(text) <= TRIES_MAX:
        raise ServiceNotice(f"Нужно целое число попыток от 1 до {TRIES_MAX}.")
    total = await give_tries(tg.uow, user.id, int(text))
    note = f"🍀 Выдано попыток: {text}. Теперь на счёте: {total}."
    if is_discord(user.id) or has_bot():  # a Discord message does not need the Telegram bot
        await to_client(tg.bot, tg.uow, user.id, "🍀 Попыток в подарок: {count}", count=int(text))
    return finalize(await card_panel(tg, user, note))


async def _tell(tg: TgCtx, user_id: int) -> None:
    try:
        await tg.bot.send_message(user_id, "👮 Вас сделали админом. Откройте админку: /admin")
    except TelegramAPIError as error:
        log.info("The new admin %s was not told: %s", user_id, error)


@form("admin_add")
async def on_admin_add(tg: TgCtx, _arg: int, text: str) -> Reply:
    admins.require_main(tg.config, tg.user_id)
    user = await tg.uow.users.find(_found(text))
    if user is None:
        raise ServiceNotice("Не нашёл такого пользователя. Он должен хотя бы раз открыть магазин.")
    await admins.add(tg.uow, tg.config, tg.user_id, user.id)
    if not is_discord(user.id) and has_bot():
        await give_admin_commands(tg.bot, user.id)
        await _tell(tg, user.id)
    note = f"✅ {admin_name(user, user.id)} теперь админ."
    return finalize(await admins_list(tg, 1, note))


async def _promo_field(tg: TgCtx, arg: int, field: str, text: str) -> Reply:
    name, value = await typed(tg, field, text)
    await store_field(tg, arg, **{name: value})
    return finalize(await after_field(tg, name, arg))


def _promo_form(kind: str, field: str) -> None:
    async def work(tg: TgCtx, arg: int, text: str) -> Reply:
        return await _promo_field(tg, arg, field, text)

    form(kind)(work)


for step in ("code", "percent", "uses", "expiry"):
    _promo_form(f"promo_field.{step}", step)
