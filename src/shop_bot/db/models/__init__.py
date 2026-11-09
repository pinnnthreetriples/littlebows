from shop_bot.db.base import Base
from shop_bot.db.models import (
    admins,
    captcha,
    content,
    games,
    invoices,
    notices,
    shop,
    tariffs,
    videos,
)

MODEL_MODULES = (admins, captcha, content, games, invoices, notices, shop, tariffs, videos)
metadata = Base.metadata
