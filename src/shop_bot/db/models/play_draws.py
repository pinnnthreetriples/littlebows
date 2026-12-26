"""How the wheel, «Сапёр» and the secret room drew, for the owner's statistics: the settings of the
moment and the odds of each draw cannot be told later, once the owner has edited them. Written by
services/games/record.py; nothing here is shown to a player or changes what he wins. «Барабаны»
have the same in tables of their own (reels.py)."""

from datetime import datetime

from sqlalchemy import JSON, Boolean, DateTime, ForeignKey, Integer, String, func
from sqlalchemy.orm import Mapped, mapped_column

from shop_bot.db.base import Base


class GameConfig(Base):
    """What a game was set to when it was played. `kind`: «pool» (the prizes the wheel and «Сапёр»
    share) or «room» (the star wheel); `data` is described in services/games/record.py. Never
    changed or deleted once written; `digest` finds the same settings again, so they are kept once."""

    __tablename__ = "game_configs"

    id: Mapped[int] = mapped_column(primary_key=True)
    kind: Mapped[str] = mapped_column(String(8))
    digest: Mapped[str] = mapped_column(String(64), unique=True)
    data: Mapped[dict] = mapped_column(JSON)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())


class PlayDraw(Base):
    """The draw of one play of the wheel or «Сапёр». A play made before this record has none."""

    __tablename__ = "play_draws"

    play_id: Mapped[int] = mapped_column(
        ForeignKey("game_plays.id", ondelete="CASCADE"), primary_key=True, autoincrement=False
    )
    config_id: Mapped[int] = mapped_column(ForeignKey("game_configs.id"))
    # {prize id: weight} of this very draw: after the hidden limits, the newbie's scenario, the week's
    # correction and the kinder first plays. A prize of the settings missing here is one the archive
    # could not pay out then.
    weights: Mapped[dict] = mapped_column(JSON)
    admin: Mapped[bool] = mapped_column(Boolean, default=False, server_default="0")
    # The choice about the won videos (deck.py, chests.py): when it was made (UTC; None: not yet, or
    # there was none to make) and whether the time ran out instead.
    chosen_at: Mapped[datetime | None] = mapped_column(DateTime, default=None)
    late: Mapped[bool] = mapped_column(Boolean, default=False, server_default="0")
    # «Сапёр»: the hats the player opened, by their places 0…8, in order («481»). The page tells it,
    # so it is for the statistics only. None: it told nothing.
    hats: Mapped[str | None] = mapped_column(String(8), default=None)


class GameRefusal(Base):
    """How many plays of a `game` («wheel», «mines», «room», or a withdrawal of stars:
    «withdraw») were refused on a `day` (shop time) for
    a `reason` (webapp/refusals.py), as `reel_refusals` counts the spins of «Барабаны». No player is
    named."""

    __tablename__ = "game_refusals"

    day: Mapped[str] = mapped_column(String(10), primary_key=True)
    game: Mapped[str] = mapped_column(String(8), primary_key=True)
    reason: Mapped[str] = mapped_column(String(16), primary_key=True)
    count: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
