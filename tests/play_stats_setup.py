"""Plays with their records (services/games/journal.py), put in the database as they are, for the
tests of the reports."""

from datetime import datetime

from shop_bot.db.models.games import GamePlay
from shop_bot.db.models.play_stats import PlayStat
from shop_bot.repos.uow import Uow

VIDEO, EMPTY = 1, 2  # the ids of the two prizes


def pool(rtp: float = 0.5, key: float = 100) -> dict:
    """The numbers of a wheel of two prizes: a video, and nothing."""
    nothing = {"videos": 0, "tries": 0, "discount": 0, "coupon": False}
    return {
        "prizes": [nothing | {"id": VIDEO, "videos": 1}, nothing | {"id": EMPTY}],
        "settings": {},
        "plan": {"rtp": rtp, "key": key},
    }


async def add_play(
    uow: Uow, game_id: int, user_id: int, at: datetime, config: int, **what: object
) -> GamePlay:
    """`won`: a video came out; `cost`, `admin`, `hats`, `late`: as the record keeps them."""
    won = bool(what.get("won"))
    play = GamePlay(
        user_id=user_id,
        game_id=game_id,
        free=False,
        source=what.get("source", "bought"),
        request_id=f"seed-{game_id}-{user_id}-{at.isoformat()}",
        prize_id=VIDEO if won else EMPTY,
        videos_count=int(won),
        tries_count=0,
        discount_pct=0,
        deck_kept=what.get("kept"),
        deck_sold=what.get("sold"),
        result=what.get("result", {}),
        created_at=at,
    )
    uow.add(play)
    await uow.flush()
    record = {key: what[key] for key in ("cost", "admin", "hats", "late") if key in what}
    weights = {str(VIDEO): 1, str(EMPTY): 3}
    uow.add(PlayStat(play_id=play.id, config_id=config, weights=weights, **record))
    await uow.flush()
    return play
