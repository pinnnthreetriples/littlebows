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
    scenarios,
    shop,
    support,
    tariffs,
    video_delivery,
    video_starter,
    videos,
    visits,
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
    scenarios,
    shop,
    support,
    tariffs,
    video_delivery,
    video_starter,
    videos,
    visits,
)
metadata = Base.metadata
