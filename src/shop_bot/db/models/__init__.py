from shop_bot.db.base import Base
from shop_bot.db.models import catalog, content, copier, games, notices, shop, videos

MODEL_MODULES = (catalog, content, copier, games, notices, shop, videos)
metadata = Base.metadata
