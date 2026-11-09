from datetime import datetime
from typing import Any

from aiogram import Bot
from aiogram.types import CallbackQuery, Message, TelegramObject, User

from shop_bot.handlers.context import make_ctx, run
from shop_bot.repos.captcha import MAX_ATTEMPTS
from shop_bot.repos.uow import Uow
from shop_bot.services import captcha
from shop_bot.services.i18n import mark, t
from shop_bot.services.lifetime import utc_now
from shop_bot.services.screens import compose

WRONG = mark("Неверный код. Попробуйте ещё раз.")


def source_of(event: TelegramObject) -> str | None:
    text = (event.text or "").split(maxsplit=1) if isinstance(event, Message) else []
    if len(text) == 2 and text[0].split("@")[0] == "/start":
        return text[1][:64]
    return None


async def _prompt(event: TelegramObject, uow: Uow, user_id: int, now: datetime, bot: Bot) -> None:
    row = await uow.captcha.challenge(user_id, captcha.new_code(), now)
    locked = row.attempts >= MAX_ATTEMPTS
    screen = await compose(uow, "captcha_locked" if locked else "captcha")
    if await uow.captcha.claim_send(user_id, now):
        await uow.commit()
        if locked:
            await bot.send_message(user_id, screen.text, entities=screen.entities, parse_mode=None)
        else:
            await bot.send_photo(
                user_id,
                captcha.image_of(row.code),
                caption=screen.text,
                caption_entities=screen.entities,
                parse_mode=None,
            )
    else:
        await uow.commit()
    if isinstance(event, CallbackQuery):
        await event.answer(t(captcha.REQUIRED), show_alert=True)


async def gate(event: TelegramObject, data: dict[str, Any], user: User) -> None:
    uow: Uow = data["uow"]
    now = utc_now()
    record = await uow.users.get(user.id)
    if record is None:
        await uow.users.touch(user.id, user.username, user.first_name[:128], source_of(event))
    elif isinstance(event, Message) and event.text and not event.text.startswith("/"):
        if await uow.captcha.answer(user.id, event.text.strip(), now):
            await uow.commit()
            ctx = make_ctx(event, data)
            await ctx.state.clear()
            await run(event, ctx, "language", fresh=True)
            return
        row = await uow.captcha.get(user.id)
        await uow.commit()
        if row is not None and row.attempts >= MAX_ATTEMPTS:
            screen = await compose(uow, "captcha_locked")
            await event.answer(screen.text, entities=screen.entities, parse_mode=None)
        else:
            await event.answer(t(WRONG))
    await _prompt(event, uow, user.id, now, data["bot"])
