from sqlalchemy import ColumnElement, case, exists, func, select, update
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import InstrumentedAttribute

from shop_bot.db.models.games import GamePlay
from shop_bot.db.models.room import BONUS, BOUGHT, TryKeyMove
from shop_bot.db.models.shop import User
from shop_bot.repos.contacts import ContactRepo
from shop_bot.repos.try_key_moves import TryKeyMoveRepo
from shop_bot.services.identity import GUEST_MIN


def _account_left(taken: int) -> dict[InstrumentedAttribute[int], ColumnElement[int]]:
    """What becomes of the tries bought from the account when `taken` bought ones are spent: they are the
    last to go, and with each goes its share of the stars paid for them, so that no star and no try is
    counted twice however the player gets rid of them."""
    left = User.game_tries - taken
    more = User.account_tries > left  # some of those go too
    return {
        User.account_tries: case((more, left), else_=User.account_tries),
        User.account_stars: case(
            (more, User.account_stars * left // User.account_tries), else_=User.account_stars
        ),
    }


class UserRepo:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session
        self.try_key_moves = TryKeyMoveRepo(session)
        self.contacts = ContactRepo(session)

    async def get(self, user_id: int) -> User | None:
        return await self.session.get(User, user_id)

    async def touch(
        self, user_id: int, username: str | None, first_name: str, source: str | None
    ) -> tuple[User, bool]:
        user = await self.session.get(User, user_id)
        if user is None:
            user = User(id=user_id, username=username, first_name=first_name, source=source)
            self.session.add(user)
            await self.session.flush()
            return user, True
        user.username = username
        user.first_name = first_name
        if user.blocked:
            await self.unblock(user_id)
        return user, False

    async def find(self, query: str) -> User | None:
        query = query.strip().removeprefix("@")
        if query.isdigit():
            return await self.session.get(User, int(query))
        stmt = select(User).where(func.lower(User.username) == query.lower())
        return await self.session.scalar(stmt)

    async def find_by_username(self, username: str) -> list[User]:
        clean = username.strip().removeprefix("@").lower()
        if not clean:
            return []
        stmt = select(User).where(func.lower(User.username) == clean).order_by(User.id.asc())
        return list((await self.session.scalars(stmt)).all())

    async def banned_count(self) -> int:
        stmt = select(func.count()).select_from(User).where(User.banned.is_(True))
        return int(await self.session.scalar(stmt) or 0)

    async def newest(self, limit: int, offset: int) -> list[User]:
        stmt = select(User).order_by(User.created_at.desc(), User.id.desc())
        return list((await self.session.scalars(stmt.limit(limit).offset(offset))).all())

    async def audience(self) -> list[int]:
        stmt = select(User.id).where(User.blocked.is_(False), User.banned.is_(False))
        return list((await self.session.scalars(stmt)).all())

    async def audience_langs(self) -> list[tuple[int, str | None]]:
        """Who a broadcast reaches, with the language each one chose (None: not chosen)."""
        stmt = select(User.id, User.lang).where(User.blocked.is_(False), User.banned.is_(False))
        return [(row.id, row.lang) for row in (await self.session.execute(stmt)).all()]

    async def mark_blocked(self, user_ids: list[int]) -> None:
        if user_ids:
            await self.contacts.moved(user_ids, blocked=True)
            await self.session.execute(
                update(User).where(User.id.in_(user_ids)).values(blocked=True)
            )

    async def unblock(self, user_id: int) -> None:
        """The user can be written to again: their waiting videos go out at once."""
        await self.contacts.moved([user_id], blocked=False)
        await self.session.execute(
            update(User).where(User.id == user_id, User.blocked.is_(True)).values(blocked=False)
        )

    async def clear_promo(self, user_id: int, code: str | None = None) -> bool:
        """Drops the promo code the user applied (only `code`, when given): True when one was
        dropped. One statement, so of two simultaneous callers only one gets True."""
        stmt = update(User).where(User.id == user_id, User.promo_code.is_not(None))
        if code is not None:
            stmt = stmt.where(func.upper(User.promo_code) == code.upper())
        result = await self.session.execute(
            stmt.values(promo_code=None).execution_options(synchronize_session=False)
        )
        if getattr(result, "rowcount", 0) != 1:
            return False
        user = await self.session.get(User, user_id)
        if user is not None:
            await self.session.refresh(user)  # the row changed behind the loaded object's back
        return True

    async def _reload(self, user_id: int) -> None:
        user = await self.session.get(User, user_id)
        if user is not None:
            await self.session.refresh(user)  # the row changed behind the loaded object's back

    async def add_tries(
        self,
        user_id: int,
        count: int,
        *,
        bonus: bool,
        kind: str,
        ref: int | None = None,
        account_stars: int = 0,
    ) -> None:
        """Adds game tries, won or gifted ones (`bonus`) or bought ones, and writes the ledger row
        (`kind`, `ref`: TryKeyMove). One statement, so parallel additions never lose one.
        `account_stars`: what the player's account paid for these bought ones."""
        column = User.bonus_tries if bonus else User.game_tries
        account_tries = count if account_stars else 0
        result = await self.session.execute(
            update(User)
            .where(User.id == user_id)
            .values(
                {
                    column: column + count,
                    User.account_tries: User.account_tries + account_tries,
                    User.account_stars: User.account_stars + account_stars,
                }
            )
            .execution_options(synchronize_session=False)
        )
        if getattr(result, "rowcount", 0) == 1:
            what = BONUS if bonus else BOUGHT
            await self.try_key_moves.write(user_id, what, count, kind, ref)
        await self._reload(user_id)

    async def set_banned(self, user_id: int, banned: bool) -> None:
        user = await self.session.get(User, user_id)
        if user is not None:
            user.banned = banned

    async def take_try(
        self, user_id: int, source: str | None = None, *, kind: str, ref: int | None = None
    ) -> TryKeyMove | None:
        """Spends one try, a won one before a bought one (or only the one `source` names): its
        ledger row (`what`: «bonus» or «bought»), or None, and nothing is written, when there was
        none. Conditional statements, so of two parallel plays on the last try only one gets it."""
        for what, column in ((BONUS, User.bonus_tries), (BOUGHT, User.game_tries)):
            if source not in (None, what):
                continue
            result = await self.session.execute(
                update(User)
                .where(User.id == user_id, column > 0)
                .values({column: column - 1, **(_account_left(1) if what == BOUGHT else {})})
                .execution_options(synchronize_session=False)
            )
            if getattr(result, "rowcount", 0) == 1:
                move = await self.try_key_moves.write(user_id, what, -1, kind, ref)
                await self._reload(user_id)
                return move
        await self._reload(user_id)
        return None

    async def take_tries(self, user_id: int, count: int, *, kind: str, ref: int) -> int | None:
        """Spends `count` tries at once, the won ones first, and writes a ledger row for each sort:
        how many of them were bought ones, or None, and nothing is taken, when there are fewer.
        Caller holds the player's writer lock (video_starter.lock)."""
        user = await self.session.get(User, user_id, populate_existing=True)
        if user is None or user.tries_balance < count:
            return None
        won = min(user.bonus_tries, count)
        result = await self.session.execute(
            update(User)
            .where(User.id == user_id, User.bonus_tries >= won, User.game_tries >= count - won)
            .values(
                {
                    User.bonus_tries: User.bonus_tries - won,
                    User.game_tries: User.game_tries - (count - won),
                    **_account_left(count - won),
                }
            )
            .execution_options(synchronize_session=False)
        )
        done = getattr(result, "rowcount", 0) == 1
        for what, taken in ((BONUS, won), (BOUGHT, count - won)):
            if done and taken:
                await self.try_key_moves.write(user_id, what, -taken, kind, ref)
        await self._reload(user_id)
        return count - won if done else None

    async def clawback_tries(self, user_id: int, count: int, ref: int) -> tuple[int, int]:
        """Takes back up to `count` bought game tries on a refund of the invoice `ref`:
        (taken, shortfall).

        Caller holds the player's writer lock (video_starter.lock)."""
        if count <= 0:
            return 0, 0
        user = await self.session.get(User, user_id, populate_existing=True)
        if user is None:
            return 0, count
        taken = min(max(user.game_tries or 0, 0), count)
        if taken <= 0:
            return 0, count
        result = await self.session.execute(
            update(User)
            .where(User.id == user_id, User.game_tries >= taken)
            .values({User.game_tries: User.game_tries - taken, **_account_left(taken)})
            .execution_options(synchronize_session=False)
        )
        done = getattr(result, "rowcount", 0) == 1
        if done:
            await self.try_key_moves.write(user_id, BOUGHT, -taken, "refund", ref)
        await self._reload(user_id)
        if not done:
            return 0, count
        return taken, count - taken

    async def luck_reminder_due(self, day: str, limit: int) -> list[tuple[int, str | None]]:
        """Who gets «🍀 Бесплатная попытка снова доступна» on `day`: players (at least one play)
        who want it, have not blocked the bot, were not reminded today and have not used a free
        try today already. (user id, language), at most `limit`."""
        played = exists().where(GamePlay.user_id == User.id)
        today = exists().where(GamePlay.user_id == User.id, GamePlay.day == day)
        stmt = (
            select(User.id, User.lang)
            .where(
                User.blocked.is_(False),
                User.banned.is_(False),
                User.luck_reminder.is_(True),
                User.luck_reminded_on.is_distinct_from(day),
                played,
                ~today,
            )
            .order_by(User.id)
            .limit(limit)
        )
        return [(row.id, row.lang) for row in (await self.session.execute(stmt)).all()]

    async def with_language(self) -> list[tuple[int, str | None]]:
        """The Telegram users the bot can write to who have picked a language: (id, language)."""
        stmt = (
            select(User.id, User.lang)
            .where(
                User.blocked.is_(False),
                User.banned.is_(False),
                User.lang.is_not(None),
                User.id < GUEST_MIN,
            )
            .order_by(User.id)
        )
        return [(row.id, row.lang) for row in (await self.session.execute(stmt)).all()]

    async def mark_reminded(self, user_id: int, day: str) -> None:
        await self.session.execute(
            update(User).where(User.id == user_id).values(luck_reminded_on=day)
        )
