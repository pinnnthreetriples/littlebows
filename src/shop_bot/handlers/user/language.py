from aiogram import Router
from aiogram.types import CallbackQuery

from shop_bot.handlers.context import Ctx, make_ctx, run, view
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import LangCb
from shop_bot.services.i18n import LANGS, current, edit_lang_key, using
from shop_bot.services.render import Rendered
from shop_bot.services.screens import compose


@view("language")
async def language_view(ctx: Ctx) -> Rendered:
    flags = [
        cb(name, LangCb(code=code).pack(), "success" if code == current() else None)
        for code, name in LANGS.items()
    ]
    rows = [flags[i : i + 2] for i in range(0, len(flags), 2)]
    return await compose(ctx.uow, "language", slots={"langs": rows}, admin=ctx.edit_mode)


async def on_lang(query: CallbackQuery, callback_data: LangCb, **data: object) -> None:
    if callback_data.code not in LANGS:
        await query.answer()
        return
    ctx = make_ctx(query, data)
    user = await ctx.uow.users.get(ctx.user_id)
    after = (await ctx.state.get_data()).get("after_lang")
    key = "main"
    if after == "web_play":
        await ctx.state.update_data(after_lang=None)
        if user is not None:
            user.welcomed = True
        key = "web_play"
    if user is not None:
        user.lang = callback_data.code
        if not user.welcomed:  # a new account: the welcome comes once, in place of the menu
            user.welcomed = True
            key = "welcome"
    if ctx.is_admin:  # the shop's own language picker also ends «🌐 Язык правки»
        await ctx.uow.settings.set(edit_lang_key(ctx.user_id), "")
    with using(callback_data.code):
        await run(query, ctx, key)


def register(router: Router) -> None:
    router.callback_query.register(on_lang, LangCb.filter())
