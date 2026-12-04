from shop_bot.db.base import Base
from shop_bot.db.models import (
    admins,
    content,
    discord,
    games,
    invoices,
    notices,
    premium,
    repeat,
    shop,
    support,
    tariffs,
    video_delivery,
    video_starter,
    videos,
)

MODEL_MODULES = (
    admins,
    content,
    discord,
    games,
    invoices,
    notices,
    premium,
    repeat,
    shop,
    support,
    tariffs,
    video_delivery,
    video_starter,
    videos,
)
metadata = Base.metadata
