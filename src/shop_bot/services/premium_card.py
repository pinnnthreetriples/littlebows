"""What a buyer sees of premium videos: the list of offers and the card of one.

The card is a DB screen (`premium_card`, `premium_sold_out`, `premium_owned`: the owner edits their
words and buttons) with the offer's own picture, GIF or video on top. The offer's name, its
prices and how many copies are left are put above the screen's text, its description under it, so
a caption that is too long loses the end of the description and never the price. A sold-out card
shows its media under a spoiler. Buying goes on in the common payment flow (services/premium.py)."""

from dataclasses import dataclass
from datetime import datetime

from aiogram.types import MessageEntity

from shop_bot.db.models.premium import PremiumOffer
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import SysCb
from shop_bot.repos.uow import Uow
from shop_bot.services.entities import load_entities, utf16_len
from shop_bot.services.i18n import mark, t
from shop_bot.services.lifetime import utc_now
from shop_bot.services.premium_texts import description_of, name_of
from shop_bot.services.pricing import usd
from shop_bot.services.render import Media, Rendered, Rows
from shop_bot.services.screens import compose

CARD, SOLD_OUT, OWNED = "premium_card", "premium_sold_out", "premium_owned"
BUY = "sys:premium_buy"
OPEN = "premium_card"
HELD_NOTE = mark("Копия зарезервирована за вами: оплатите счёт, пока резерв не закончился.")
PAYING_NOTE = mark(
    "Все оставшиеся копии сейчас оплачивают. Загляните позже: если оплата не пройдёт, "
    "копия вернётся в продажу."
)


@dataclass(frozen=True)
class Standing:
    """How the offer stands for one buyer: which screen shows it, a note under the prices, whether
    they can buy now, how many copies are left."""

    screen: str
    note: str = ""
    buy: bool = True
    left: int = 0


async def sold_out(uow: Uow, offer: PremiumOffer) -> bool:
    """All copies are sold, or the owner shows the offer as sold out."""
    return offer.status == "sold_out_manual" or (
        await uow.premium.sold_count(offer.id) >= offer.stock_total
    )


async def standing(uow: Uow, offer: PremiumOffer, user_id: int, now: datetime) -> Standing:
    """The buyer's own copy comes first, then «sold out» (all copies sold, or the owner says so),
    then a held copy of theirs (they may still pay for it), then «all left copies are being paid»."""
    if await uow.premium.owns(offer, user_id):
        return Standing(OWNED, buy=False)
    if await sold_out(uow, offer):
        return Standing(SOLD_OUT, buy=False)
    left = await uow.premium.left(offer, now)
    mine = await uow.premium.copy_of(offer.id, user_id)
    if mine is not None and mine.status == "held" and (mine.expires_at or now) > now:
        return Standing(CARD, t(HELD_NOTE), left=left)
    if left <= 0:
        return Standing(CARD, t(PAYING_NOTE), buy=False)
    return Standing(CARD, left=left)


def _head(offer: PremiumOffer, found: Standing) -> tuple[str, list[MessageEntity]]:
    """The name in bold, then (for a copy that can be bought) the prices and the copies left."""
    name = name_of(offer)
    lines = [name]
    if found.screen == CARD:
        lines.append(f"⭐ {offer.price_stars} · 💲 {usd(offer.price_cents)}")
        lines.append(t("Осталось {left} из {total}", left=found.left, total=offer.stock_total))
        if found.note:
            lines.append(found.note)
    bold = MessageEntity(type="bold", offset=0, length=utf16_len(name))
    return "\n".join(lines) + "\n\n", [bold]


def media_of(offer: PremiumOffer, *, spoiler: bool = False) -> Media | None:
    """The offer's own teaser; None when it has none (the screen's own media shows then)."""
    if not offer.media_file_id:
        return None
    return Media(
        offer.media_file_id,
        offer.media_kind,
        spoiler or offer.media_spoiler,
        offer.media_caption_above,
    )


async def card(uow: Uow, offer: PremiumOffer, user_id: int, admin: bool = False) -> Rendered:
    """The offer as `user_id` sees it now."""
    found = await standing(uow, offer, user_id, utc_now())
    description, raw = description_of(offer)
    head, head_entities = _head(offer, found)
    return await compose(
        uow,
        found.screen,
        arg=offer.id,
        head=head,
        head_entities=head_entities,
        tail=description if description.strip() else "",
        tail_entities=load_entities(raw),
        media=media_of(offer, spoiler=found.screen == SOLD_OUT),
        hide=frozenset() if found.buy else frozenset({BUY}),
        admin=admin,
    )


async def listing(uow: Uow, offers: list[PremiumOffer], admin: bool = False) -> Rendered:
    """The offers as buttons: the name, the price and how many copies are left."""
    now = utc_now()
    rows: Rows = []
    for offer in offers:
        left = await uow.premium.left(offer, now)
        name = name_of(offer)
        if await sold_out(uow, offer):
            label = t("{name} · распродано", name=name)
        elif left <= 0:
            label = t("{name} · копии оплачиваются", name=name)
        else:
            label = t(
                "{name} · ⭐ {stars} · осталось {left}",
                name=name,
                stars=offer.price_stars,
                left=left,
            )
        rows.append([cb(label, SysCb(name=OPEN, arg=offer.id).pack())])
    return await compose(uow, "premium_list", slots={"premium_offers": rows}, admin=admin)
