"""«🌐 Сайт» of the statistics: does the web version bring sales. One line a step for the period,
each with its share of the step above it (repos/site_funnel.py counts them, services/site_visits.py
counts the openings and who is on the site now)."""

from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from shop_bot.handlers.admin.common import adm, panel, section
from shop_bot.handlers.admin.stats import DAYS_BACK, PERIODS, counted, money
from shop_bot.handlers.context import Ctx
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.repos.stats import Money
from shop_bot.services.render import Rendered, Rows
from shop_bot.services.site_visits import ONLINE

SITE = "st_site"
SITE_PERIODS = ("today", "d7", "d30")


@dataclass(frozen=True)
class SiteFunnel:
    opened: int = 0
    guests: int = 0  # pressed «Начать»
    signed_in: int = 0  # Telegram users who signed in on the site
    played: int = 0
    to_telegram: int = 0
    buyers: int = 0
    paid: Money = Money()
    online: int = 0


def share(count: int, base: int) -> str:
    """« (38%)» of the step above; nothing when the step above is empty."""
    return f" ({round(count * 100 / base)}%)" if base else ""


def site_text(period: str, found: SiteFunnel) -> str:
    """«Играли» is a share of all who came in (guests and Telegram users), «Купили» of all who are
    in Telegram (the guests who went there and the Telegram users who signed in)."""
    came, in_telegram = found.guests + found.signed_in, found.to_telegram + found.signed_in
    steps = [
        f"👀 Открыли сайт {found.opened}",
        f"▶️ Нажали «Начать» {found.guests}{share(found.guests, found.opened)}",
        f"🔑 Вошли кодом {found.signed_in}",
        f"🎮 Играли {found.played}{share(found.played, came)}",
        f"✈️ Перешли в Telegram {found.to_telegram}{share(found.to_telegram, found.played)}",
        f"💰 Купили {found.buyers}{share(found.buyers, in_telegram)} {money(found.paid)}",
    ]
    blocks = [[f"🌐 Сайт 📅 {PERIODS[period]}"], steps, [f"🟢 Сейчас на сайте {found.online}"]]
    return "\n\n".join("\n".join(block) for block in blocks)


def site_rows(period: str) -> Rows:
    periods = [
        cb(f"✅ {PERIODS[key]}" if key == period else PERIODS[key], adm(SITE, value=key))
        for key in SITE_PERIODS
    ]
    return [periods, [cb("⬅️ Назад", adm("stats", value=period))]]


async def site_funnel(ctx: Ctx, period: str, now: datetime) -> SiteFunnel:
    tz, site = ctx.config.tz, ctx.uow.site
    span = await counted(ctx, period, now)
    first_day = now.astimezone(tz).date() - timedelta(days=DAYS_BACK[period])
    buyers, paid = await site.buyers(span)
    return SiteFunnel(
        opened=await site.opens(first_day.isoformat()),
        guests=await site.guests(span),
        signed_in=await site.signed_in(span),
        played=await site.players(span),
        to_telegram=await site.to_telegram(span),
        buyers=buyers,
        paid=paid,
        online=ONLINE.count(),
    )


@section(SITE)
async def site_section(ctx: Ctx, data: AdmCb) -> Rendered:
    period = data.value if data.value in SITE_PERIODS else "today"
    found = await site_funnel(ctx, period, datetime.now(UTC))
    return panel(site_text(period, found), site_rows(period))
