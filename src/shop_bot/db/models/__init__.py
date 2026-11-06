from shop_bot.db.base import Base
from shop_bot.db.models import catalog, content, copier, games, notices, shop

MODEL_MODULES = (catalog, content, copier, games, notices, shop)
metadata = Base.metadata
