"""`/videocard`: switches the «Купить видео» card on and off for an admin, until the admin panel
has a place for it (docs/VIDEO_WIDGET_SPEC.md, section 9, point 7). Not in any command menu."""

from aiogram.filters import Command, CommandObject
from aiogram.types import Message

from shop_bot.repos.uow import Uow
from shop_bot.services.widgets.entry import pilot_ids
from shop_bot.services.widgets.intake import WidgetRouter

ENABLED, PILOT, PERCENT = (
    "video_widgets_enabled",
    "video_widgets_pilot_ids",
    "video_widgets_rollout_percent",
)
USAGE = (
    "/videocard — состояние\n"
    "/videocard on | off — включить или выключить карточку\n"
    "/videocard pilot 123,456 — кому показывать (pilot - очищает список)\n"
    "/videocard percent 10 — доля всех пользователей, от 0 до 100"
)


async def _status(uow: Uow) -> str:
    on = "включена" if await uow.settings.get_bool(ENABLED) else "выключена"
    ids = sorted(pilot_ids(await uow.settings.get(PILOT)))
    percent = await uow.settings.get_int(PERCENT)
    pilot = ", ".join(str(i) for i in ids) or "никому"
    return f"Карточка покупки видео: {on}.\nПилот: {pilot}.\nДоля пользователей: {percent}%."


async def on_videocard(message: Message, command: CommandObject, uow: Uow) -> None:
    args = (command.args or "").split()
    match args:
        case []:
            pass
        case ["on" | "off" as switch]:
            await uow.settings.set(ENABLED, "1" if switch == "on" else "0")
        case ["pilot", *rest] if rest and ("".join(rest) == "-" or pilot_ids("".join(rest))):
            ids = "".join(rest)
            await uow.settings.set(PILOT, "" if ids == "-" else ids)
        case ["percent", value] if value.isdecimal() and int(value) <= 100:
            await uow.settings.set(PERCENT, value)
        case _:
            await message.answer(USAGE)
            return
    await message.answer(await _status(uow))


def register(router: WidgetRouter) -> None:
    router.message.register(on_videocard, Command("videocard"))
