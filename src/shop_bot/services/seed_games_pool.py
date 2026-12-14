# The games: (kind, title). They all draw from one prize pool, made with the wheel (the wheel's
# one tier, repos/games.py POOL_GAME). A prize is (videos, weight): 0 videos is «Пусто», the
# chance of a prize is weight / sum of weights. The wheel has up to 12 sectors, here 8; with these weights a try
# gives 0.83 videos on average. A bought try draws with the same weights at first (`paid_weight`);
# the pool keeps an empty prize, the one a play falls back to when the hidden limits take the
# others out (services/games/policy.py).
GAMES = (("wheel", "Колесо фортуны"), ("dice", "Кости"), ("mines", "Сапёр"))
TIER_TITLE = "Призы"
PRIZES: tuple[tuple[int, int], ...] = (
    (0, 50),
    (1, 22),
    (1, 12),
    (2, 6),
    (2, 4),
    (3, 3),
    (5, 2),
    (10, 1),
)
# The prizes of tries the newbies' scenarios play (services/games/scenarios.py): (tries, weight),
# the smallest weight, so other players win them rarely.
TRY_PRIZES: tuple[tuple[int, int], ...] = ((1, 1), (3, 1))
