"""Screens of «🎬 Видео › Каналы»: what is connected now, and what each change does."""

from shop_bot.handlers.admin.common import adm, panel
from shop_bot.handlers.admin.video_channel_info import ChannelInfo, channel_info
from shop_bot.handlers.context import Ctx
from shop_bot.keyboards.builder import cb
from shop_bot.repos.video_starter import CHANNEL
from shop_bot.services.channel_posts import CHANNEL_KEY, PREMIUM_CHANNEL
from shop_bot.services.identity import is_discord
from shop_bot.services.render import Rendered
from shop_bot.services.video_starter_scan import has_file

SECTION = "video_sources"


def route(action: str = "list", value: str = "") -> str:
    return adm(SECTION, action, value=value)


def videos_word(count: int) -> str:
    """«1 видео», «5 видео»: the word does not change."""
    return f"{count} видео"


async def main_numbers(ctx: Ctx, ref: str) -> tuple[int, int]:
    """(videos of the main channel, videos of other Telegram channels) in the archive."""
    return await ctx.uow.video_channels.archive_split(ref)


async def starter_numbers(ctx: Ctx) -> tuple[int, int]:
    """(active videos of the beginners' channel, those the bot holds as a file)."""
    active = [v for v in await ctx.uow.video_starter.inventory() if v.active]
    return len(active), sum(1 for v in active if has_file(v))


def channel_lines(info: ChannelInfo) -> list[str]:
    return [f"📺 {info.name}", *filter(None, [info.access])]


async def overview(ctx: Ctx, note: str = "") -> Rendered:
    main = await channel_info(ctx, await ctx.uow.settings.get(CHANNEL_KEY))
    starter = await channel_info(ctx, await ctx.uow.settings.get(CHANNEL))
    lines = [
        f"{note}🎬 Видео › Каналы",
        "",
        "1️⃣ Основной · обычная продажа",
        *channel_lines(main),
        "",
        "2️⃣ Новичков · первые покупки",
        *channel_lines(starter),
    ]
    rows = [
        [cb("✏️ Основной", route("main")), cb("✏️ Новичков", route("starter"))],
        [cb("🔁 Поменять местами", route("swap"))],
    ]
    if not is_discord(ctx.user_id):
        premium = await channel_info(ctx, await ctx.uow.settings.get(PREMIUM_CHANNEL))
        lines += ["", "3️⃣ Премиум · ограниченные выпуски", *channel_lines(premium)]
        rows.append([cb("💎 Премиум-канал", route("premium_channel"))])
    lines += [
        "",
        "Каналы меняются только здесь. Прежние видео канала новичков остаются у начатых "
        "подборок; «Поменять местами» назначает его основным за один шаг.",
    ]
    rows.append([cb("⬅️ Видео", adm("videos"))])
    return panel("\n".join(lines), rows)


async def main_screen(ctx: Ctx, note: str = "") -> Rendered:
    ref = await ctx.uow.settings.get(CHANNEL_KEY)
    info = await channel_info(ctx, ref)
    own, other = await main_numbers(ctx, ref)
    lines = [f"{note}🎬 Видео › Каналы › Основной", "", *channel_lines(info)]
    if not ref:
        lines += [
            "",
            f"📦 В архиве: {videos_word(other)}",
            "",
            "Подключите канал основной продажи.",
        ]
        rows = [[cb("➕ Подключить канал", route("main_keep"))]]
    else:
        lines += ["", f"📦 В архиве из этого канала: {videos_word(own)}"]
        if other:
            lines.append(
                f"📚 Из других каналов: {videos_word(other)} — их тоже получают покупатели."
            )
        lines += [
            "",
            "🔁 Заменить — подключить новый канал, видео прежних каналов убрать из выдачи.",
            "➕ Сменить, прежние оставить — новые видео берутся из нового канала, "
            "прежние продолжают выдаваться.",
        ]
        rows = [
            [cb("🔁 Заменить канал", route("main_replace"))],
            [cb("➕ Сменить, прежние оставить", route("main_keep"))],
        ]
        if other:
            rows.append([cb(f"🧹 Убрать видео других каналов ({other})", route("main_clean"))])
    rows.append([cb("⬅️ Каналы", route())])
    return panel("\n".join(lines), rows)


async def starter_screen(ctx: Ctx, note: str = "") -> Rendered:
    ref = await ctx.uow.settings.get(CHANNEL)
    total, ready = await starter_numbers(ctx)
    lines = [
        f"{note}🎬 Видео › Каналы › Новичков",
        "",
        *channel_lines(await channel_info(ctx, ref)),
    ]
    if ref:
        lines += ["", f"🎞 Видео канала: {total} · готовы к выдаче: {ready}"]
    lines += [
        "",
        "При смене канала подборка выключится, порядок сбросится; уже начатые подборки сохранятся.",
    ]
    label = "🔁 Сменить канал" if ref else "➕ Подключить канал"
    rows = [[cb(label, route("starter_change"))], [cb("⬅️ Каналы", route())]]
    return panel("\n".join(lines), rows)


def replace_confirm(old: ChannelInfo, new: ChannelInfo, own: int, other: int) -> Rendered:
    """What a replacement does, before it is done; `own` is what the new channel already has."""
    lines = [
        "🎬 Видео › Каналы › Основной › Замена",
        "",
        "🔁 Заменить основной канал?",
        f"Было: {old.name}",
        f"Станет: {new.name}",
        "",
        f"Из выдачи уберутся: {videos_word(other)} прежних каналов.",
        f"Останется: {videos_word(own)} нового канала.",
        "Уже выданные покупателям видео у них сохранятся.",
    ]
    risky = own == 0
    if risky:
        lines += [
            "",
            "⚠️ В новом канале бот пока не знает ни одного видео: после замены покупать будет "
            "нечего. Безопаснее: «Сменить, прежние оставить», добавить видео в новый канал, "
            "потом «Убрать видео других каналов».",
        ]
    label = "⚠️ Всё равно заменить" if risky else "✅ Заменить"
    rows = [
        [cb(label, route("replace_apply", new.ref))],
        [cb("Отмена", route("main"))],
    ]
    return panel("\n".join(lines), rows)


def clean_confirm(info: ChannelInfo, own: int, other: int) -> Rendered:
    lines = [
        "🎬 Видео › Каналы › Основной › Уборка",
        "",
        f"🧹 Убрать {videos_word(other)} других каналов из выдачи?",
        f"Основной канал: {info.name}",
        f"Останется: {videos_word(own)} этого канала.",
        "",
        "Уже выданные покупателям видео у них сохранятся. Убранное можно вернуть: "
        "«Видео › Архив › Добавить» ссылками.",
    ]
    rows = [
        [cb(f"✅ Убрать {other}", route("clean_apply", info.ref))],
        [cb("Отмена", route("main"))],
    ]
    return panel("\n".join(lines), rows)
