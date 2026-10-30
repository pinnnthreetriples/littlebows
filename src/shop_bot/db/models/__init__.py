from shop_bot.db.base import Base
from shop_bot.db.models import catalog, content, copier, shop

MODEL_MODULES = (catalog, content, copier, shop)
metadata = Base.metadata
