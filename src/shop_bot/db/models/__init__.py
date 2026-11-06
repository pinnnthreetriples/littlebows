from shop_bot.db.base import Base
from shop_bot.db.models import content, games, invoices, notices, shop, tariffs, videos

MODEL_MODULES = (content, games, invoices, notices, shop, tariffs, videos)
metadata = Base.metadata
