"""«🎨 Тексты и кнопки»: every screen the shop shows, edited in the language the admin picks."""

from shop_bot.handlers.admin.common import adm, panel, section
from shop_bot.handlers.context import Ctx
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import AdmCb, EditCb
from shop_bot.services.errors import Notice
from shop_bot.services.i18n import LANGS, current, using
from shop_bot.services.notices.rules import SCREEN_PREFIX
from shop_bot.services.render import Rendered


async def _toggle_edit(ctx: Ctx) -> None:
    key = f"edit_mode:{ctx.user_id}"
    ctx.edit_mode = not await ctx.uow.settings.get_bool(key)
    await ctx.uow.settings.set(key, "1" if ctx.edit_mode else "0")


@section("screens")
async def screens_list(ctx: Ctx, data: AdmCb) -> Rendered:
    if data.action == "edittoggle":
        await _toggle_edit(ctx)
    rows = [
        [cb(s.title or s.key, EditCb(action="hub", screen_id=s.id).pack())]
        for s in await ctx.uow.screens.all()
        if not s.key.startswith(SCREEN_PREFIX)  # edited from their notification's card
    ]
    edit = "✏️ Правка прямо на экранах: вкл" if ctx.edit_mode else "✏️ Правка прямо на экранах: выкл"
    rows.insert(0, [cb(f"🌐 Язык правки: {LANGS[current()]}", adm("editlang"), "primary")])
    rows.insert(1, [cb(edit, adm("screens", "edittoggle"))])
    rows.append([cb("🌐 Перевести всё заново", adm("translate"))])
    text = (
        "Тексты и кнопки. Выберите экран — в нём меняются текст, картинка и каждая кнопка.\n"
        "Экраны идут в том порядке, как их проходит покупатель.\n"
        f"Тексты и надписи кнопок правятся на языке {LANGS[current()]}; цвета, иконки, "
        "картинки и действия — общие для всех языков."
    )
    return panel(text, rows)


@section("editlang")
async def edit_language(ctx: Ctx, data: AdmCb) -> Rendered:
    """The admin edits the language they view the shop in: switching here switches both."""
    if data.action == "set" and data.value in LANGS:
        user = await ctx.uow.users.get(ctx.user_id)
        if user is None:
            raise Notice("Сначала нажмите /start.")
        user.lang = data.value
        with using(data.value):
            return await screens_list(ctx, AdmCb(section="screens"))
    flags = [
        cb(name, adm("editlang", "set", value=code), "success" if code == current() else None)
        for code, name in LANGS.items()
    ]
    rows = [flags[i : i + 2] for i in range(0, len(flags), 2)]
    rows.append([cb("⬅️ К экранам", adm("screens"))])
    return panel("На каком языке править тексты и надписи кнопок?", rows)
