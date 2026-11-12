"""What the card shows, worked out from the database on every request (spec, section 5).

Nothing here is stored: the state is a pure function of the card row, the prices, the stock, the
buyer's promo code and their invoice. The keys are short because the answer must fit 950 bytes:
r revision, s state, n videos, o presets [count, available], mn/mx limits, st videos in stock
(only when that is what limits the choice), b price, t total, d discount %, pc code, fr free,
iid/ex/u invoice id, its end in unix minutes, its payment link."""

from dataclasses import dataclass
from datetime import UTC
from typing import Any
from urllib.parse import urlsplit

from aiogram import Bot

from shop_bot.config import Settings
from shop_bot.db.models.invoices import Invoice
from shop_bot.db.models.video_widget import VideoWidgetCard
from shop_bot.repos.uow import Uow
from shop_bot.services.checkout import method_is_on
from shop_bot.services.i18n import mark, t
from shop_bot.services.lifetime import deadline, time_left
from shop_bot.services.payables import price_of
from shop_bot.services.video_starter import capacity
from shop_bot.services.videos import Terms, quote, terms

LINK_MAX = 256
PRESETS_MAX = 3
DEFAULT_COUNT = 5
CLOSED = ("closed", "dead", "uncertain")
FAILED = mark("Не удалось создать счёт. Попробуйте через минуту.")


@dataclass(frozen=True)
class Frame:
    """The terms and the stock a choice is checked against."""

    terms: Terms
    stock: int

    @property
    def top(self) -> int:
        """The most that can be bought now."""
        return min(self.terms.maximum, self.stock)

    def allows(self, count: int) -> bool:
        """Whether `count` is a count the shop sells (the stock is another matter)."""
        current = self.terms
        return count in current.options or current.minimum <= count <= current.maximum

    def default(self) -> int:
        return max(self.terms.minimum, min(DEFAULT_COUNT, self.terms.maximum))


async def frame(uow: Uow, user_id: int) -> Frame:
    return Frame(await terms(uow), await capacity(uow, user_id))


def pay_link(url: str | None) -> str | None:
    """The payment link when it is a Telegram one the widget can open, and short enough to carry."""
    parts = urlsplit(url or "")
    if parts.scheme != "https" or parts.hostname != "t.me" or len(url or "") > LINK_MAX:
        return None
    return url


def unix_minutes(moment) -> int:
    return int(moment.replace(tzinfo=UTC).timestamp() // 60)


def _head(card: VideoWidgetCard, shown: Frame) -> dict[str, Any]:
    head: dict[str, Any] = {
        "r": card.rev,
        "mn": shown.terms.minimum,
        "mx": shown.top,
        "o": [[n, int(n <= shown.top)] for n in shown.terms.options[:PRESETS_MAX]],
    }
    if shown.stock < shown.terms.maximum:
        head["st"] = shown.stock
    return head


async def selection(
    uow: Uow, config: Settings, stars_bot: Bot | None, card: VideoWidgetCard
) -> dict[str, Any]:
    """The choice of videos: states sel (also free), none, lim and nopay."""
    shown = await frame(uow, card.user_id)
    head = _head(card, shown)
    if shown.stock == 0:
        return {**head, "s": "none"}
    count = card.count
    if not shown.allows(count) or count > shown.top:
        full = shown.terms.total_stars(count)
        return {**head, "s": "lim", "n": count, "b": full, "t": full}
    payable = await quote(uow, count)
    price = await price_of(uow, card.user_id, payable)
    state: dict[str, Any] = {**head, "s": "sel", "n": count, "b": payable.stars, "t": price.stars}
    if price.discount.code is not None:
        state.update(d=price.discount.percent, pc=price.discount.code)
    if price.free:
        state["fr"] = 1
    elif not await method_is_on(uow, config, "stars", stars_bot):
        state["s"] = "nopay"
    return state


async def live_invoice(uow: Uow, card: VideoWidgetCard) -> Invoice | None:
    """The card's own invoice while it can still be paid."""
    if card.invoice_id is None:
        return None
    invoice = await uow.invoices.get(card.invoice_id)
    if invoice is None or invoice.user_id != card.user_id or invoice.status != "pending":
        return None
    minutes = await uow.settings.get_int("invoice_minutes")
    return (
        invoice
        if invoice.method == "stars" and time_left(invoice, minutes).total_seconds() > 0
        else None
    )


async def invoice_state(uow: Uow, card: VideoWidgetCard, invoice: Invoice) -> dict[str, Any]:
    minutes = await uow.settings.get_int("invoice_minutes")
    state: dict[str, Any] = {
        "r": card.rev,
        "s": "inv",
        "n": invoice.item,
        "b": (await terms(uow)).total_stars(invoice.item),
        "t": invoice.stars,
        "iid": invoice.id,
        "ex": unix_minutes(deadline(invoice, minutes)),
    }
    if invoice.discount_pct:
        state.update(d=invoice.discount_pct, pc=invoice.promo_code or "")
    link = pay_link(invoice.pay_url)
    if link is not None:
        state["u"] = link
    return state


def closed_state(card: VideoWidgetCard) -> dict[str, Any]:
    return {"r": card.rev, "s": "old"}


async def build(
    uow: Uow,
    config: Settings,
    stars_bot: Bot | None,
    card: VideoWidgetCard,
    *,
    enabled: bool = True,
) -> dict[str, Any]:
    """The state of `card`. A closed card, or any card while the widgets are switched off, shows
    only what is still alive: a live invoice can be paid, everything else is «old»."""
    invoice = await live_invoice(uow, card)
    if invoice is not None:
        return await invoice_state(uow, card, invoice)
    if card.status in CLOSED or not enabled:
        return closed_state(card)
    state = await selection(uow, config, stars_bot, card)
    if card.op_status == "accepted":
        state["s"] = "prep"
    elif card.op_status == "failed":
        state.update(s="err", m=t(FAILED))
    return state
