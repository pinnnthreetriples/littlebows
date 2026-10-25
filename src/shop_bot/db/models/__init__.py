from shop_bot.db.base import Base
from shop_bot.db.models import catalog, content, shop

MODEL_MODULES = (catalog, content, shop)
metadata = Base.metadata
