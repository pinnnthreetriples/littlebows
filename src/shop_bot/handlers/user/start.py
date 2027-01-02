from aiogram import F, Router
from aiogram.filters import CommandObject, CommandStart, StateFilter
from aiogram.types import Message

from shop_bot import analytics
from shop_bot.db.models.shop import User
from shop_bot.handlers.context import Ctx, make_ctx, run
from shop_bot.handlers.ui import reply_hint
from shop_bot.handlers.user.navigation import CLIENT_HINT
from shop_bot.handlers.user.web import NOT_MOVED, send_moved
from shop_bot.services.commands import START_WORDS
from shop_bot.services.i18n import t
from shop_bot.services.newbie_offer import START as OFFER_START
from shop_bot.services.seed_web import PLAY_KEY as WEB_PLAY
from shop_bot.services.staff.attribution import attribute_entry
from shop_bot.services.videos import CONFIRM
from shop_bot.services.web_guests import PLAY_PREFIX, PLAY_START, Merged, adopted, guest_of, merge
from shop_bot.services.web_guests import PREFIX as GUEST_LINK


async def _register(ctx: Ctx, message: Message, args: str, via: str = "") -> tuple[User, bool]:
    """The player's row, made at his first /start with the link's tag as his source. `via`: the kind of a
    link the bot handles itself (its tag is not stored), the analytics source of a player who has none."""
    user = message.from_user
    record, new = await ctx.uow.users.touch(
        ctx.user_id,
        user.username if user else None,
        (user.first_name if user else "")[:128],
        args or None,
    )
    if args and message.chat.type == "private":
        await attribute_entry(ctx.uow, ctx.user_id, args, is_new_user=new, channel="bot")
    if (
        not ctx.is_admin and message.chat.type == "private"
    ):  # the first /start's tag stays the source
        props = {"came_from": analytics.source_of(record.source or via), "new": new}
        analytics.on_commit(ctx.uow, ctx.user_id, "bot_start", props)
    return record, new


async def _restart(message: Message, data: dict[str, object], args: str) -> None:
    """«🏠 Главное меню» (/start) and the start words: the main menu with its keys under the
    chat. Only a person without a language is asked for one first; «🌐 Язык» changes it later."""
    ctx = make_ctx(message, data)
    record, _ = await _register(ctx, message, args)
    await ctx.state.clear()
    # A command sends a new screen: editing the old one in place is invisible to a user who
    # cleared the chat on their side, and the command itself is deleted, so nothing would show.
    await run(message, ctx, "main" if record.lang else "language", fresh=True)


def _videos_link(args: str) -> int | None:
    """What a link of the Mini App's offer asks for: 0 for the regular videos (/start videos), a
    count for its payment screen (/start videos_<count>), None for any other link."""
    if args == OFFER_START:
        return 0
    head, _, count = args.partition("_")
    if head == OFFER_START and count.isascii() and count.isdecimal() and len(count) <= 6:
        return int(count)
    return None


async def _open_videos(message: Message, data: dict[str, object], count: int = 0) -> None:
    """/start videos: «Купить видео −50%» of the Mini App's offer opens the regular videos, where
    the discount applies (services/newbie_offer.py). With a `count` — a button of a discount won
    in a game (services/game_discount_offer.py) — the payment screen of that many videos."""
    ctx = make_ctx(message, data, count)
    record, _ = await _register(ctx, message, "", via="videos")
    await ctx.state.clear()
    opened = CONFIRM if count else "videos_regular"
    await run(message, ctx, opened if record.lang else "language", fresh=True)


async def _adopt(message: Message, data: dict[str, object], args: str) -> None:
    """/start web_...: «📲 Открыть в Telegram» on the site of a guest. The guest's account moves
    into this one, and what waited for Telegram (an invoice, a video) comes after the menu. The
    site gets nothing of this account: its owner signs in there with the one-time link below.
    An account that took web_guests.MAX_GUESTS guests already takes no more: the bot says so."""
    ctx = make_ctx(message, data)
    record, new = await _register(ctx, message, "", via="web")
    token = ctx.config.bot_token.get_secret_value()
    guest_id = guest_of(token, args) if message.chat.type == "private" else None
    merged = (
        Merged.NOTHING
        if guest_id is None
        else await merge(ctx.uow, guest_id, ctx.user_id, user_is_new=new)
    )
    await ctx.uow.commit()
    await ctx.state.clear()
    if merged is Merged.FULL:  # the guest stays on the site; this account goes on in Telegram
        await run(message, ctx, NOT_MOVED, fresh=True)
        return
    await run(message, ctx, "main" if record.lang else "language", fresh=True)
    if guest_id is not None and merged is Merged.MOVED:
        await adopted(ctx.bot, guest_id, ctx.user_id)
        await send_moved(ctx)


async def _open_web_play(message: Message, data: dict[str, object], args: str) -> None:
    """/start play or /start play_web_...: lands on the rich `web_play` screen last."""
    ctx = make_ctx(message, data)
    record, new = await _register(ctx, message, "", via="play")
    await ctx.state.clear()
    if args.startswith(PLAY_PREFIX) and message.chat.type == "private":
        token = ctx.config.bot_token.get_secret_value()
        guest_id = guest_of(token, args)
        merged = (
            Merged.NOTHING
            if guest_id is None
            else await merge(ctx.uow, guest_id, ctx.user_id, user_is_new=new)
        )
        await ctx.uow.commit()
        if merged is Merged.MOVED and guest_id is not None:
            await adopted(ctx.bot, guest_id, ctx.user_id)
    if not record.lang:
        await ctx.state.update_data(after_lang=WEB_PLAY)
        await run(message, ctx, "language", fresh=True)
        return
    await run(message, ctx, WEB_PLAY, fresh=True)


async def on_start(message: Message, command: CommandObject, **data: object) -> None:
    args = command.args or ""
    if args == PLAY_START or args.startswith(PLAY_PREFIX):
        await _open_web_play(message, data, args)
        return
    if args.startswith(GUEST_LINK):
        await _adopt(message, data, args)
        return
    count = _videos_link(args)
    if count is not None and message.chat.type == "private":
        await _open_videos(message, data, count)
        return
    if args.startswith("support_"):  # the retired link of a support dialogue: a plain /start
        args = ""
    if args.startswith("archive_"):
        if message.chat.type != "private":
            await reply_hint(message, t(CLIENT_HINT))
            return
        raw = args.removeprefix("archive_")
        valid = raw.isascii() and raw.isdecimal() and len(raw) <= 19
        issue_id = int(raw) if valid else 0
        ctx = make_ctx(message, data, issue_id if 0 < issue_id < 2**63 else 0)
        await ctx.state.clear()
        await run(message, ctx, "archive_video", fresh=True)
        return
    await _restart(message, data, args[:64])


async def on_start_word(message: Message, **data: object) -> None:
    await _restart(message, data, "")


def register(router: Router) -> None:
    router.message.register(on_start, CommandStart(), F.from_user)
    router.message.register(
        on_start_word, StateFilter(None), F.from_user, F.text.lower().strip().in_(START_WORDS)
    )
