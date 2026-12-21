"""The weekly corrections of the paid wheel (services/games/stoploss.py)."""

from datetime import datetime

from sqlalchemy import DateTime, Float, Integer, func
from sqlalchemy.orm import Mapped, mapped_column

from shop_bot.db.base import Base


class PayoutCorrection(Base):
    """One recount: what the last week's paid plays took (`spent`) and gave back in stars
    (`paid_out`: won in the room and with the jackpot), the return the wheel is set to (`target`,
    0…1) and the factor the videos' weights for bought tries are multiplied by from then on
    (1: as the owner set them; also when `plays` were too few to judge)."""

    __tablename__ = "payout_corrections"

    id: Mapped[int] = mapped_column(primary_key=True)
    plays: Mapped[int] = mapped_column(Integer)
    spent: Mapped[int] = mapped_column(Integer)
    paid_out: Mapped[int] = mapped_column(Integer)
    target: Mapped[float] = mapped_column(Float)
    factor: Mapped[float] = mapped_column(Float)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now(), index=True)
