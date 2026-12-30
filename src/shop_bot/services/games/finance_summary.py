"""Lifetime game cash in USD, current obligations and a period cohort of withdrawals.
Shop sales are separate. Stress reserves 2% of all recent Stars receipts and the cost
of payouts exposed to actual reversals, in addition to the ordinary payout budget."""

from dataclasses import dataclass
from datetime import datetime
from statistics import mean

from shop_bot.repos.antifraud import PlayerActivity
from shop_bot.repos.finance import Revenue
from shop_bot.repos.span import Span
from shop_bot.repos.uow import Uow
from shop_bot.repos.withdraw_history import Observation
from shop_bot.services.games.antifraud import gate_settings
from shop_bot.services.games.policy import BOUGHT
from shop_bot.services.games.reels import fund, terms
from shop_bot.services.games.tries import cheapest
from shop_bot.services.games.withdraw import min_withdraw
from shop_bot.services.stars_pool import HOLD

STARS_IN, STARS_OUT, STRESS = 0.013, 0.015, 0.02


@dataclass(frozen=True)
class Strategy:
    requests: int
    partial: float | None
    full: float | None
    immediate: float | None
    end_of_pack: float | None
    mean_fraction: float | None
    mean_remainder: float | None
    repeat: float | None
    known_balances: int
    known_tries: int
    players: int


@dataclass(frozen=True)
class Reels:
    raw: int
    fund: int
    jackpot_open: bool
    free_rtp: float | None
    paid_rtp: float | None


@dataclass(frozen=True)
class Margins:
    gross_usd: float
    actual: float | None
    stress: float | None
    risk_usd: float


@dataclass(frozen=True)
class Summary:
    revenue: Revenue
    refunded_stars: int
    sent: int
    pending: int
    l_now: int
    l_max: int
    early_losses: int
    margin: Margins
    reels: Reels
    strategy: Strategy


def margins(income: Revenue, sent: int, maximum: int, losses: int) -> Margins:
    gross = income.stars_in * STARS_IN + income.crypto_cents / 100
    risk = STRESS * income.recent_stars_21d * STARS_IN + losses * STARS_OUT
    if not gross:
        return Margins(gross, None, None, risk)
    return Margins(
        gross, 1 - sent * STARS_OUT / gross, 1 - ((sent + maximum) * STARS_OUT + risk) / gross, risk
    )


def strategy(rows: list[Observation], players: int, again: int) -> Strategy:
    balances = [r.stars for r in rows if r.stars is not None]
    tries = [r.tries for r in rows if r.tries is not None]
    partial = [n for n in balances if n > 0]
    ratios = [r.amount / r.deposit for r in rows if r.deposit and r.deposit > 0]
    return Strategy(
        len(rows),
        len(partial) / len(balances) if balances else None,
        balances.count(0) / len(balances) if balances else None,
        sum(n > 0 for n in tries) / len(tries) if tries else None,
        tries.count(0) / len(tries) if tries else None,
        mean(ratios) if ratios else None,
        mean(partial) if partial else None,
        again / players if players else None,
        len(balances),
        len(tries),
        players,
    )


async def _reels(uow: Uow, without: frozenset[int]) -> Reels:
    raw = await fund.raw(uow, without)
    big = fund.BigPrizes(await uow.settings.get_int(fund.BIG_STARS), max(raw, 0))
    prizes = await uow.reels.prizes.all()
    rules = await terms.terms_now(uow)
    paid = rules.share(prizes, BOUGHT)
    jackpot = max((p.amount for p in prizes if p.kind == "stars" and p.paid_weight > 0), default=0)
    return Reels(
        raw,
        big.fund,
        jackpot > 0 and big.payable("stars", jackpot, BOUGHT),
        rules.share(prizes, "free"),
        paid / cheapest(1) if paid is not None else None,
    )


def available(balance: int, act: PlayerActivity, least: int, deposit: bool, wager: int) -> int:
    if deposit and not act.deposited_stars:
        return 0
    if wager:
        balance = min(balance, max(0, act.wagered_stars // wager - act.withdrawn_stars))
    return balance if balance >= least else 0


async def summary(uow: Uow, span: Span, now: datetime) -> Summary:
    repo, without = uow.finance, span.without
    least = await min_withdraw(uow)
    deposit, wager = await gate_settings(uow)
    candidates = await repo.candidates(least, without)
    activities = await uow.antifraud.activities(list(candidates))
    extra = sum(
        available(candidates[uid], act, least, deposit, wager) for uid, act in activities.items()
    )
    sent, pending, maximum = await repo.liabilities(wager, without)
    if not wager:
        maximum = pending + (await uow.economy.balances(without))[1]
    income = await repo.revenue(now - HOLD, now, without)
    losses = await repo.early_losses(HOLD.days, without)
    refunded = await uow.stats.refunded_stars(Span(without=without))
    return Summary(
        income,
        refunded,
        sent,
        pending,
        pending + extra,
        maximum,
        losses,
        margins(income, sent, maximum, losses),
        await _reels(uow, without),
        strategy(*await repo.withdrawals(span)),
    )
