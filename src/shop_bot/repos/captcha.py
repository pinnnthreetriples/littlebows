from datetime import datetime, timedelta

from sqlalchemy import delete, or_, update
from sqlalchemy.dialects.sqlite import insert
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.captcha import Captcha
from shop_bot.db.models.shop import User

MAX_ATTEMPTS = 3


class CaptchaRepo:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def get(self, user_id: int) -> Captcha | None:
        return await self.session.get(Captcha, user_id, populate_existing=True)

    async def challenge(self, user_id: int, code: str, now: datetime) -> Captcha:
        values = {"code": code, "expires_at": now + timedelta(minutes=5), "attempts": 0}
        stmt = insert(Captcha).values(user_id=user_id, **values)
        await self.session.execute(
            stmt.on_conflict_do_update(
                index_elements=[Captcha.user_id],
                set_=values | {"sent_at": None},
                where=Captcha.expires_at <= now,
            )
        )
        row = await self.session.get(Captcha, user_id, populate_existing=True)
        if row is None:
            raise LookupError("CAPTCHA challenge was not saved")
        return row

    async def answer(self, user_id: int, text: str, now: datetime) -> bool:
        stmt = (
            update(Captcha)
            .where(
                Captcha.user_id == user_id,
                Captcha.expires_at > now,
                Captcha.attempts < MAX_ATTEMPTS,
            )
            .values(attempts=Captcha.attempts + 1)
            .returning(Captcha.code)
        )
        expected = await self.session.scalar(stmt)
        if expected is None or text != expected:
            return False
        await self.session.execute(
            update(User).where(User.id == user_id).values(captcha_verified=True)
        )
        await self.session.execute(delete(Captcha).where(Captcha.user_id == user_id))
        return True

    async def claim_send(self, user_id: int, now: datetime) -> bool:
        stmt = update(Captcha).where(
            Captcha.user_id == user_id,
            or_(Captcha.sent_at.is_(None), Captcha.sent_at <= now - timedelta(seconds=3)),
        )
        result = await self.session.execute(stmt.values(sent_at=now))
        return getattr(result, "rowcount", 0) == 1
