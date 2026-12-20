# The games: (kind, title). They all draw from one prize pool, made with the wheel (the wheel's
# one tier, repos/games.py POOL_GAME). A prize is (videos, weight): 0 videos is «Пусто», the
# chance of a prize is weight / sum of weights. The wheel has up to 12 sectors, here 8; with these weights a free try
# gives 0.83 videos on average. Bought tries draw with `PAID_WEIGHTS` / `TRY_PAID_WEIGHTS` so that
# with the 100..10 000 star room wheel (avg 129.60 stars/key) and 25-star spin price, paid RTP stays
# around 45.7% (~54% house edge) and never undercuts direct video sales.
# The pool keeps an empty prize, the one a play falls back to when the hidden limits take the
# others out (services/games/policy.py).
GAMES = (("wheel", "Колесо удачи"), ("dice", "Кости"), ("mines", "Сапёр"))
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
# Bought-try weights matching `PRIZES` (0..100, editable in admin/Mini App).
PAID_WEIGHTS: tuple[int, ...] = (100, 3, 1, 1, 0, 1, 0, 0)
# The prizes of tries the newbies' scenarios play (services/games/scenarios.py): (tries, weight),
# the smallest weight, so other players win them rarely.
TRY_PRIZES: tuple[tuple[int, int], ...] = ((1, 1), (3, 1))
# Bought-try weights matching `TRY_PRIZES`: frequent small respin hits keep paid spins exciting.
TRY_PAID_WEIGHTS: tuple[int, ...] = (14, 3)
