from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.content import Setting

DEFAULTS: dict[str, str] = {
    "promo_enabled": "1",
    "per_page": "8",
    "cryptobot_enabled": "1",
    "stars_enabled": "1",
    "star_price_usd": "0.013",
    "topup_min_usd": "1",
    "copier_price_cents": "400",
    "video_price_cents": "100",
    "video_options": "1,5",
    "video_min": "1",
    "video_max": "50",
    "topup_amounts": "5,10,20,50",
    "invoice_minutes": "60",
    "ref_percent": "5",
    "price_label": "Цена:",
    "price_label_entities": "[]",
    "label_product": "Товар:",
    "label_product_entities": "[]",
    "label_total": "К оплате:",
    "label_total_entities": "[]",
    "label_balance": "Ваш баланс:",
    "label_balance_entities": "[]",
    "label_short": "Не хватает",
    "label_short_entities": "[]",
    "label_name": "Имя:",
    "label_name_entities": "[]",
    "label_id": "ID:",
    "label_id_entities": "[]",
    "label_tag": "Тег:",
    "label_tag_entities": "[]",
    "label_profile_balance": "Баланс:",
    "label_profile_balance_entities": "[]",
    "label_purchases": "Покупок:",
    "label_purchases_entities": "[]",
    "label_promo": "Промокод на следующую покупку:",
    "label_promo_entities": "[]",
}


class SettingsRepo:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def get(self, key: str) -> str:
        row = await self.session.get(Setting, key)
        return row.value if row else DEFAULTS.get(key, "")

    async def get_int(self, key: str) -> int:
        value = await self.get(key)
        return int(value) if value.lstrip("-").isdigit() else int(DEFAULTS.get(key, "0") or 0)

    async def get_bool(self, key: str) -> bool:
        return (await self.get(key)) == "1"

    async def set(self, key: str, value: str) -> None:
        row = await self.session.get(Setting, key)
        if row is None:
            self.session.add(Setting(key=key, value=value))
        else:
            row.value = value

    async def all(self) -> dict[str, str]:
        rows = (await self.session.scalars(select(Setting))).all()
        return DEFAULTS | {row.key: row.value for row in rows}
