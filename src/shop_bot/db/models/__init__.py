from shop_bot.db.base import Base
from shop_bot.db.models import catalog, content, copier, notices, shop

MODEL_MODULES = (catalog, content, copier, notices, shop)
metadata = Base.metadata
