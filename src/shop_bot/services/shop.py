import json

from shop_bot.repos.uow import Uow
from shop_bot.services.i18n import BASE, current, mark, source_hash, t

# Captions the bot puts before values on the profile; the admin may restyle them with premium
# emoji. Each is stored as the setting <key> plus <key>_entities.
LABELS = {
    "label_name": mark("Имя:"),
    "label_id": mark("ID:"),
    "label_tag": mark("Тег:"),
    "label_purchases": mark("Покупок:"),
    "label_promo": mark("Промокод на следующую покупку:"),
}


def _stored(key: str) -> str:
    """Russian captions are the settings themselves; other languages are stored next to them."""
    return key if current() == BASE else f"{key}@{current()}"


async def label(uow: Uow, key: str) -> tuple[str, list[dict]]:
    text = await uow.settings.get(_stored(key))
    if not text:  # a language the admin has not restyled: the shipped translation, plain
        return t(LABELS[key]), []
    return text, json.loads(await uow.settings.get(f"{_stored(key)}_entities") or "[]")


async def set_label(uow: Uow, key: str, text: str, entities: list[dict]) -> None:
    await uow.settings.set(_stored(key), text)
    await uow.settings.set(f"{_stored(key)}_entities", json.dumps(entities))
    if current() != BASE:  # the owner's own translation: automatic ones keep away from it
        russian = await uow.settings.get(key), json.loads(await uow.settings.get(f"{key}_entities"))
        await uow.settings.set(f"{_stored(key)}_manual", source_hash(*russian))
