"""The paid wheel set by two numbers instead of a weight per prize.

R, the return: the stars a paid play gives back per star spent (economics.paid_rtp). H, the hit rate: the share of paid plays that win anything.

`solve` keeps the prizes and how they relate inside two groups, and scales the groups: the cheap
prizes (worth less than the play: a discount, a try) by one number, the dear ones (worth the play
or more: videos, several tries) by another, so that

    cheap + dear = H                      (the rest, 1 − H, is «Пусто»)
    cheap × m_cheap + dear × m_dear = R

where a prize is worth, in plays: videos × `key` (the room's average stars per key / the play's
price); tries × R (a won try is one more play of the same wheel); a discount 0. The weights are whole
numbers out of TOTAL, so the return lands near R, not on it: `state` tells what came out. Only the
weights for bought tries change; what the players see (`weight`) stays."""

from collections.abc import Sequence
from typing import Any

from shop_bot.db.models.games import GamePrize
from shop_bot.repos.uow import Uow
from shop_bot.services import admin_journal
from shop_bot.services.errors import Notice
from shop_bot.services.games.economics import MAX_RTP, check_rtp, paid_rtp, room_average
from shop_bot.services.games.policy import paid_weight

TOTAL = 1000  # the paid weights `solve` writes add up to this
PRESETS = {"hard": (40, 40), "balance": (50, 45), "generous": (60, 50)}  # name: (R %, H %)
RTP_RANGE = (10, int(MAX_RTP * 100))
HIT_RANGE = (5, 95)
NEAR = 1.0  # a preset is «the one in use» when both numbers are within this many points of it
NEEDS_EMPTY = "Не получается: на колесе нет сектора «Пусто» с шансом больше 0."
NEEDS_BOTH = (
    "Не получается: для платных попыток нужны и дешёвые призы (скидка, попытка), и дорогие (видео)."
)
OUT_OF_REACH = (
    "Не получается: при {hit}% выигрышных попыток эти призы дают отдачу от {low:.0f}% до "
    "{high:.0f}%. Измените отдачу, частоту или призы."
)


def _wheel_rtp(prizes: Sequence[GamePrize], weights: Sequence[int], key: float) -> float:
    """What the wheel itself gives back per star with these paid weights (economics.paid_rtp)."""
    total = sum(weights)
    videos = sum(w * p.videos_count for w, p in zip(weights, prizes, strict=True)) / total
    tries = sum(w * p.tries_count for w, p in zip(weights, prizes, strict=True)) / total
    return videos * key / (1 - tries) if tries < 1 else float("inf")


def _round(shares: Sequence[float]) -> list[int]:
    """Whole weights out of TOTAL by the largest remainders; a share above 0 never rounds to 0."""
    exact = [s * TOTAL for s in shares]
    out = [max(int(x), 1 if x > 0 else 0) for x in exact]
    by_rest = sorted(range(len(exact)), key=lambda i: exact[i] - int(exact[i]), reverse=True)
    for i in by_rest[: max(TOTAL - sum(out), 0)]:
        out[i] += 1
    return out


def _tune(prizes: Sequence[GamePrize], weights: list[int], key: float, target: float) -> None:
    """Moves single units between the prizes that win (so H stays) while the wheel's return gets
    closer to `target`. A prize never loses its last unit."""
    wins = [i for i, p in enumerate(prizes) if weights[i] > 0 and not p.empty]

    def miss() -> float:
        return abs(_wheel_rtp(prizes, weights, key) - target)

    for _ in range(TOTAL):
        best, move = miss(), None
        for up in wins:
            for down in wins:
                if up == down or weights[down] <= 1:
                    continue
                weights[up] += 1
                weights[down] -= 1
                if miss() < best - 1e-12:
                    best, move = miss(), (up, down)
                weights[up] -= 1
                weights[down] += 1
        if move is None:
            return
        weights[move[0]] += 1
        weights[move[1]] -= 1


def solve(prizes: Sequence[GamePrize], key: float, rtp: float, hit: float) -> list[int]:
    """The paid weight of every prize, in their order, for the return `rtp` and the hit rate `hit`
    (both 0…1); `key`: the room's average stars per key over the play's price. Raises Notice when
    these prizes cannot give them."""
    now = [paid_weight(p) for p in prizes]
    empty = [i for i, p in enumerate(prizes) if p.empty and p.weight > 0]
    if not empty:
        raise Notice(NEEDS_EMPTY)
    worth = [p.videos_count * key + p.tries_count * rtp for p in prizes]
    wins = [i for i, p in enumerate(prizes) if not p.empty and now[i] > 0]
    cheap, dear = [i for i in wins if worth[i] < 1], [i for i in wins if worth[i] >= 1]
    # without a video nothing is worth a star: tries alone only lead to more tries
    if not cheap or not any(prizes[i].videos_count for i in dear):
        raise Notice(NEEDS_BOTH)
    mass = {True: sum(now[i] for i in cheap), False: sum(now[i] for i in dear)}
    m_cheap = sum(now[i] * worth[i] for i in cheap) / mass[True]
    m_dear = sum(now[i] * worth[i] for i in dear) / mass[False]
    dear_share = (rtp - hit * m_cheap) / (m_dear - m_cheap)
    if not 0 < dear_share < hit:
        low, high = hit * m_cheap, hit * m_dear
        raise Notice(OUT_OF_REACH.format(hit=round(hit * 100), low=low * 100, high=high * 100))
    shares = [0.0] * len(prizes)
    for i in cheap:
        shares[i] = (hit - dear_share) * now[i] / mass[True]
    for i in dear:
        shares[i] = dear_share * now[i] / mass[False]
    blank = sum(now[i] for i in empty)
    for i in empty:
        shares[i] = (1 - hit) * (now[i] / blank if blank else 1 / len(empty))
    weights = _round(shares)
    _tune(prizes, weights, key, rtp)
    return weights


async def _terms(uow: Uow) -> tuple[float, list[tuple[int, int]], int]:
    """The key's worth in plays, the room's sectors and the play's price."""
    sectors = [(s.stars, s.weight) for s in await uow.wallet.sectors()]
    price = await uow.settings.get_int("game_try_price_stars")
    return room_average(sectors) / price if price > 0 else 0.0, sectors, price


async def apply(uow: Uow, rtp_pct: int, hit_pct: int) -> None:
    """Sets the paid weights of the wheel's prizes for the return and the hit rate asked for."""
    prizes = await uow.games.prizes((await uow.games.main_tier()).id)
    key, sectors, price = await _terms(uow)
    weights = solve(prizes, key, rtp_pct / 100, hit_pct / 100)
    after = [
        GamePrize(
            videos_count=p.videos_count,
            tries_count=p.tries_count,
            discount_pct=p.discount_pct,
            weight=p.weight,
            paid_weight=w,
        )
        for p, w in zip(prizes, weights, strict=True)
    ]
    check_rtp(after, sectors, price)  # refused before anything is written
    now = await state(uow, prizes)
    before = f"отдача {now['rtp'] * 100:.0f}%" if now["rtp"] is not None else "отдача без предела"
    admin_journal.changed(
        uow,
        uow.actor,
        "wheel",
        "платное колесо",
        f"{before}, выигрышных {now['hit'] * 100:.0f}%",
        f"отдача {rtp_pct}%, выигрышных {hit_pct}%",
    )
    for prize, weight in zip(prizes, weights, strict=True):
        prize.paid_weight = weight
    await uow.flush()


async def state(uow: Uow, prizes: Sequence[GamePrize]) -> dict[str, Any]:
    """What the paid wheel gives now, for the editor: `rtp` (0…1; None: the tries never end), `hit` (0…1), the presets (percents) and the one in use, if any."""
    _, sectors, price = await _terms(uow)
    rtp = paid_rtp(prizes, sectors, price)
    weights = [paid_weight(p) for p in prizes]
    total = sum(weights)
    wins = sum(w for w, p in zip(weights, prizes, strict=True) if not p.empty)
    hit = wins / total if total else 0.0
    used = [
        name
        for name, (r, h) in PRESETS.items()
        if rtp is not None and abs(rtp * 100 - r) <= NEAR and abs(hit * 100 - h) <= NEAR
    ]
    return {
        "rtp": rtp,
        "hit": hit,
        "preset": used[0] if used else None,
        "presets": {name: list(pair) for name, pair in PRESETS.items()},
        "ranges": {"rtp": list(RTP_RANGE), "hit": list(HIT_RANGE)},
    }
