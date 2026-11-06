from shop_bot.db.base import Base
from shop_bot.db.models import content, games, notices, shop, videos

MODEL_MODULES = (content, games, notices, shop, videos)
metadata = Base.metadata
