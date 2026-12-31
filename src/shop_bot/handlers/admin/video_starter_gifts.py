"""Old gift keyboards no longer override the shared draw."""

from shop_bot.handlers.admin.common import panel, section
from shop_bot.handlers.admin.video_starter_view import route
from shop_bot.handlers.context import Ctx
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.services.render import Rendered

GIFTS = "vs_gift"


@section(GIFTS)
async def gifts_section(ctx: Ctx, data: AdmCb) -> Rendered:
    return panel(
        "Теперь все видео стартовой подборки равноправны. Подарок выбирается случайно.",
        [[cb("⬅️ К порядку", route("orders"))]],
    )
