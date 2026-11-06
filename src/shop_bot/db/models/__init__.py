from shop_bot.db.base import Base
from shop_bot.db.models import content, games, legacy, notices, shop, videos

MODEL_MODULES = (content, games, legacy, notices, shop, videos)
metadata = Base.metadata
