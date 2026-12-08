"""«⚙️ Настройки» → «💳 Оплата» → «🔄 Обойма ботов»: the limit of stars per bot and the spare
bots that take over in turn (services/stars_pool.py). Only the main admin: the stars go there."""

from datetime import UTC, datetime
from typing import Any

from aiogram.exceptions import TelegramAPIError
from aiogram.types import Message

from shop_bot.handlers.admin.common import AdminInput, adm, finish_input, on_input, panel, section
from shop_bot.handlers.context import Ctx
from shop_bot.handlers.ui import show
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.services import admins, stars_pool
from shop_bot.services.errors import Notice
from shop_bot.services.lifetime import utc_now
from shop_bot.services.render import Rendered, Rows

LIMIT_MAX = 10_000_000
CANCEL = [[cb("Отмена", adm("starspool"))]]


def _main_only(ctx: Ctx) -> None:
    if not admins.is_main(ctx.config, ctx.user_id):
        raise Notice("Обойму ботов для звёзд меняет только главный админ.")


def _day(ctx: Ctx, moment: datetime) -> str:
    return f"{moment.replace(tzinfo=UTC).astimezone(ctx.config.tz):%d.%m.%Y}"


def _stars(amount: int) -> str:
    return f"{amount:,}".replace(",", " ")


def _line(ctx: Ctx, spare: stars_pool.Spare, now: datetime) -> str:
    name = f"@{spare.name}" if spare.name else f"бот {spare.bot_id}"
    if spare.free_at is None:
        return f"{name} — свободен, ещё не работал"
    if spare.ready(now):
        return f"{name} — свободен, {_stars(spare.stars)} ⭐ можно вывести"
    return f"{name} — ждёт, {_stars(spare.stars)} ⭐, вывод с {_day(ctx, spare.free_at)}"


async def pool_panel(ctx: Ctx, note: str = "") -> Rendered:
    limit = await ctx.uow.settings.get_int(stars_pool.LIMIT)
    pool = await stars_pool.spares(ctx.uow)
    now = utc_now()
    bot = ctx.stars_bot
    if bot is None:
        current = "не подключён"
    else:
        name = await stars_pool.username(bot)
        got = _stars(await stars_pool.taken(ctx.uow))
        of = f" из {_stars(limit)}" if limit else ""
        current = f"@{name or bot.id} — {got}{of} ⭐"
    lines = [f"{i}. {_line(ctx, s, now)}" for i, s in enumerate(pool, start=1)]
    text = (
        f"{note}🔄 Обойма ботов для звёзд.\n\n"
        f"Лимит на одного бота: {_stars(limit) + ' ⭐' if limit else 'выключен'}\n"
        f"Сейчас принимает: {current}\n\n"
        f"В обойме ({len(pool)}):\n" + ("\n".join(lines) if lines else "пусто") + "\n\n"
        "Когда бот набирает лимит, оплату сразу принимает следующий свободный. "
        "Полный бот ждёт 21 день (раньше Telegram не даёт вывести звёзды) и снова свободен."
    )
    rows: Rows = [
        [cb(f"✏️ Лимит: {_stars(limit) if limit else 'выключен'}", adm("starspool", "limit"))],
        [cb("➕ Добавить бота", adm("starspool", "add"))],
    ]
    rows.extend(
        [
            cb(
                f"🗑 Убрать {i}. @{s.name or s.bot_id}",
                adm("starspool", "ask_del", value=str(s.bot_id)),
            )
        ]
        for i, s in enumerate(pool, start=1)
    )
    rows.append([cb("⬅️ К оплате", adm("settings", value="pay"))])
    return panel(text, rows)


async def _ask(ctx: Ctx, kind: str, text: str) -> Rendered:
    await ctx.state.set_state(AdminInput.value)
    await ctx.put(admin_input={"kind": kind})
    return panel(text, CANCEL)


@section("starspool")
async def pool_section(ctx: Ctx, data: AdmCb) -> Rendered:
    _main_only(ctx)
    if data.action == "limit":
        text = (
            "✏️ Лимит звёзд на одного бота.\n\n"
            "Пришлите число, например 10000. Когда бот наберёт столько, оплату начнёт принимать "
            "следующий из обоймы. 0 — не менять ботов."
        )
        return await _ask(ctx, "stars_limit", text)
    if data.action == "add":
        text = (
            "➕ Бот в обойму.\n\n"
            "Создайте бота у @BotFather и пришлите его токен — строку вида 123456:ABC…\n\n"
            "• Сообщение с токеном я удалю из чата, в резервную копию токен не попадает.\n"
            "• Бот начнёт принимать оплату, когда до него дойдёт очередь."
        )
        return await _ask(ctx, "stars_pool_token", text)
    if data.action == "ask_del":
        rows: Rows = [
            [cb("🗑 Да, убрать", adm("starspool", "del", value=data.value))],
            [cb("⬅️ Назад", adm("starspool"))],
        ]
        text = (
            "Убрать бота из обоймы? Звёзды на нём останутся, вывести их можно как обычно. "
            "Оплату он принимать больше не будет."
        )
        return panel(text, rows)
    if data.action == "del" and data.value.isdigit():
        await stars_pool.remove(ctx.uow, int(data.value))
        return await pool_panel(ctx, "✅ Бот убран из обоймы.\n\n")
    return await pool_panel(ctx)


@on_input("stars_limit")
async def on_limit(message: Message, ctx: Ctx, payload: dict[str, Any]) -> None:
    _main_only(ctx)
    raw = (message.text or "").replace(" ", "").strip()
    if not raw.isdigit() or int(raw) > LIMIT_MAX:
        raise Notice(f"Нужно целое число звёзд от 0 до {LIMIT_MAX}.")
    await ctx.uow.settings.set(stars_pool.LIMIT, str(int(raw)))
    await finish_input(ctx)
    await show(message, await pool_panel(ctx, "✅ Лимит сохранён.\n\n"), ctx.bot)


@on_input("stars_pool_token")
async def on_token(message: Message, ctx: Ctx, payload: dict[str, Any]) -> None:
    _main_only(ctx)
    token = (message.text or "").strip()
    warning = ""
    try:  # the token must not stay in the chat, right or wrong
        await message.delete()
    except TelegramAPIError:
        warning = "⚠️ Не удалось удалить сообщение с токеном: удалите его сами.\n\n"
    try:
        spare = await stars_pool.add(ctx.uow, ctx.stars, ctx.bot, token)
    except Notice as notice:
        raise Notice(f"{warning}{notice}") from notice
    await finish_input(ctx)
    note = f"✅ @{spare.name or spare.bot_id} добавлен в обойму.\n\n{warning}"
    await show(message, await pool_panel(ctx, note), ctx.bot)
