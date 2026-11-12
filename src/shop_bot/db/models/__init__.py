from shop_bot.db.base import Base
from shop_bot.db.models import (
    admins,
    content,
    games,
    invoices,
    notices,
    repeat,
    shop,
    support,
    tariffs,
    video_delivery,
    video_starter,
    video_widget,
    videos,
)

MODEL_MODULES = (
    admins,
    content,
    games,
    invoices,
    notices,
    repeat,
    shop,
    support,
    tariffs,
    video_delivery,
    video_starter,
    video_widget,
    videos,
)
metadata = Base.metadata
