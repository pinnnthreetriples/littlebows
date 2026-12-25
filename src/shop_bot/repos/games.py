from collections.abc import Sequence
from datetime import datetime

from sqlalchemy import ColumnElement, Select, delete, func, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.games import PLAY_SOURCES, Game, GamePlay, GamePrize, GameTier
from shop_bot.db.models.reels import ReelSpin
from shop_bot.db.models.shop import User
from shop_bot.repos.list_rows import GameStats
from shop_bot.repos.reels import pool_plays
from shop_bot.repos.span import others

# Every game draws from one prize pool: this game's first tier (`GameRepo.tiers`). The other
# games' own tiers stay in the database for the history of their old plays, unused.
POOL_GAME = "wheel"
# The games that draw from it. «Барабаны» has prizes of its own (reels.py); a row of any other kind
# is a game that is gone, kept for the history of its plays: it is listed and played nowhere.
POOL_KINDS = (POOL_GAME, "mines")
TIER_FIELDS = ("title", "enabled", "level")
PRIZE_FIELDS = (
    "videos_count",
    "tries_count",
    "discount_pct",
    "weight",
    "paid_weight",
    "title",
    "titles",
)


class GameRepo:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def games(self, only_enabled: bool = False) -> list[Game]:
        """The games that draw from the common pool (POOL_KINDS)."""
        stmt = select(Game).where(Game.kind.in_(POOL_KINDS)).order_by(Game.sort, Game.id)
        if only_enabled:
            stmt = stmt.where(Game.enabled.is_(True))
        return list((await self.session.scalars(stmt)).all())

    async def game(self, game_id: int) -> Game | None:
        return await self.session.get(Game, game_id)

    async def game_by_kind(self, kind: str) -> Game | None:
        return await self.session.scalar(select(Game).where(Game.kind == kind))

    @staticmethod
    def _pool() -> Select[GameTier]:
        """The prize pool: the first tier of POOL_GAME."""
        return (
            select(GameTier)
            .join(Game, Game.id == GameTier.game_id)
            .where(Game.kind == POOL_GAME)
            .order_by(GameTier.level, GameTier.id)
            .limit(1)
        )

    async def tiers(self, only_enabled: bool = False) -> list[GameTier]:
        """What every game draws, shows and pays from: the pool in a list, [] when there is none
        (or it is off and `only_enabled`)."""
        pool = await self.session.scalar(self._pool())
        return [pool] if pool is not None and (pool.enabled or not only_enabled) else []

    async def tiers_of(
        self, game_ids: Sequence[int], only_enabled: bool = False
    ) -> dict[int, list[GameTier]]:
        """`tiers` of many games in one query: game id -> the pool (every id has a list)."""
        tiers = await self.tiers(only_enabled) if game_ids else []
        return {game_id: list(tiers) for game_id in game_ids}

    async def tier(self, tier_id: int) -> GameTier | None:
        return await self.session.get(GameTier, tier_id)

    async def prize(self, prize_id: int) -> GamePrize | None:
        return await self.session.get(GamePrize, prize_id)

    async def prizes(self, tier_id: int) -> list[GamePrize]:
        """The tier's prizes in a stable order: a wheel segment is the index in this list."""
        stmt = select(GamePrize).where(GamePrize.tier_id == tier_id).order_by(GamePrize.id)
        return list((await self.session.scalars(stmt)).all())

    async def prizes_of(self, tier_ids: Sequence[int]) -> dict[int, list[GamePrize]]:
        """`prizes` of many tiers in one query: tier id -> its prizes (every id has a list)."""
        found: dict[int, list[GamePrize]] = {tier_id: [] for tier_id in tier_ids}
        if not found:
            return found
        stmt = select(GamePrize).where(GamePrize.tier_id.in_(found)).order_by(GamePrize.id)
        for prize in await self.session.scalars(stmt):
            found[prize.tier_id].append(prize)
        return found

    async def _pool_has(self, *where: ColumnElement[bool]) -> bool:
        """The enabled pool has a prize matching `where`."""
        tiers = await self.tiers(only_enabled=True)
        if not tiers:
            return False
        stmt = select(GamePrize.id).where(GamePrize.tier_id == tiers[0].id, *where)
        return await self.session.scalar(stmt.limit(1)) is not None

    async def has_prized_tier(self) -> bool:
        """The enabled pool has a prize of videos: without one there is nothing to play for."""
        return await self._pool_has(GamePrize.videos_count > 0)

    async def has_empty_prize(self) -> bool:
        """The enabled pool has an empty prize (GamePrize.empty): what a draw falls back to
        when the hidden limits take every other prize out (services/games/policy.py)."""
        return await self._pool_has(
            GamePrize.videos_count <= 0, GamePrize.tries_count <= 0, GamePrize.discount_pct <= 0
        )

    async def add_tier(self, game_id: int, title: str) -> GameTier:
        top = await self.session.scalar(
            select(func.max(GameTier.level)).where(GameTier.game_id == game_id)
        )
        tier = GameTier(game_id=game_id, level=(top or 0) + 1, title=title)
        self.session.add(tier)
        await self.session.flush()
        return tier

    async def main_tier(self) -> GameTier:
        """The prize pool the owner edits, every game's (made on POOL_GAME when there is none)."""
        tiers = await self.tiers()
        if tiers:
            return tiers[0]
        game = await self.game_by_kind(POOL_GAME)
        if game is None:
            raise LookupError(f"no {POOL_GAME} game to keep the prizes")
        return await self.add_tier(game.id, "Призы")

    async def update_tier(self, tier_id: int, **values: object) -> None:
        values = {k: v for k, v in values.items() if k in TIER_FIELDS}
        if values:
            await self.session.execute(
                update(GameTier).where(GameTier.id == tier_id).values(**values)
            )

    async def add_prize(
        self,
        tier_id: int,
        videos_count: int,
        weight: int = 1,
        title: str | None = None,
        tries_count: int = 0,
        paid_weight: int | None = None,
        discount_pct: int = 0,
    ) -> GamePrize:
        """A prize; without `paid_weight` a bought try draws it with its usual weight."""
        prize = GamePrize(
            tier_id=tier_id,
            videos_count=videos_count,
            tries_count=tries_count,
            discount_pct=discount_pct,
            weight=weight,
            paid_weight=weight if paid_weight is None else paid_weight,
            title=title,
            titles={},
        )
        self.session.add(prize)
        await self.session.flush()
        return prize

    async def update_prize(self, prize_id: int, **values: object) -> None:
        values = {k: v for k, v in values.items() if k in PRIZE_FIELDS}
        if values:
            await self.session.execute(
                update(GamePrize).where(GamePrize.id == prize_id).values(**values)
            )

    async def titled_prizes(self) -> list[GamePrize]:
        """Prizes with a name of their own: the owner's texts to translate."""
        stmt = select(GamePrize).where(GamePrize.title.is_not(None)).order_by(GamePrize.id)
        return list((await self.session.scalars(stmt)).all())

    async def delete_prize(self, prize_id: int) -> None:
        await self.session.execute(delete(GamePrize).where(GamePrize.id == prize_id))

    async def play_by_request(self, request_id: str) -> GamePlay | None:
        stmt = select(GamePlay).where(GamePlay.request_id == request_id)
        return await self.session.scalar(stmt)

    async def play_by_id(self, play_id: int) -> GamePlay | None:
        return await self.session.get(GamePlay, play_id)

    async def play_of_order(self, order_id: int) -> GamePlay | None:
        stmt = select(GamePlay).where(GamePlay.order_id == order_id)
        return await self.session.scalar(stmt)

    async def waiting_play(
        self, user_id: int, since: datetime, *, reels: bool = True
    ) -> GamePlay | None:
        """The player's play whose deck still waits for the choice (held after `since`); without
        `reels` those of «Барабаны» are left out."""
        stmt = select(GamePlay).where(
            GamePlay.user_id == user_id,
            GamePlay.deck_sold.is_(None),
            GamePlay.held_at > since,
        )
        stmt = stmt if reels else stmt.where(pool_plays())
        return await self.session.scalar(stmt.order_by(GamePlay.id.desc()).limit(1))

    async def expired_holds(self, before: datetime, limit: int = 50) -> list[GamePlay]:
        """Decks nobody answered: held at `before` or earlier and still without a choice. Those of a
        banned player wait until he is let back: he is sent nothing meanwhile."""
        stmt = (
            select(GamePlay)
            .join(User, User.id == GamePlay.user_id)
            .where(GamePlay.deck_sold.is_(None), GamePlay.held_at <= before, User.banned.is_(False))
        )
        return list(await self.session.scalars(stmt.order_by(GamePlay.id).limit(limit)))

    async def wins(self, user_id: int, before: int | None, limit: int) -> list[GamePlay]:
        """Plays that won something or got a streak's gift but stars, before `before`, newest first."""
        won = or_(GamePlay.videos_count > 0, GamePlay.tries_count > 0, GamePlay.discount_pct > 0)
        gift = GamePlay.streak_gift.not_in(("", "stars"))
        stmt = select(GamePlay).where(GamePlay.user_id == user_id, or_(won, gift))
        if before is not None:
            stmt = stmt.where(GamePlay.id < before)
        return list(await self.session.scalars(stmt.order_by(GamePlay.id.desc()).limit(limit)))

    async def recent_wins(self, limit: int) -> list[tuple[str, int]]:
        """(first name, videos won) of the latest plays that won something, newest first."""
        stmt = (
            select(User.first_name, GamePlay.videos_count)
            .join(User, User.id == GamePlay.user_id)
            .where(GamePlay.videos_count > 0)
            .order_by(GamePlay.id.desc())
            .limit(limit)
        )
        return [(str(name), int(won)) for name, won in (await self.session.execute(stmt)).all()]

    async def winners_since(
        self, since: datetime, limit: int
    ) -> list[tuple[str, int, int, int, int, int, datetime]]:
        """The latest plays since `since` (UTC) that won videos, tries or a discount, or sold videos
        of a deck for keys, newest first: (first name, videos, tries, discount, keys, id, created_at).
        Read through the index on `created_at`, so a window costs its own rows, not the table."""
        won = or_(
            GamePlay.videos_count > 0,
            GamePlay.tries_count > 0,
            GamePlay.discount_pct > 0,
            GamePlay.deck_sold > 0,
        )
        trial = select(ReelSpin.play_id).where(ReelSpin.play_id == GamePlay.id, ReelSpin.admin)
        stmt = (
            select(
                User.first_name,
                GamePlay.videos_count,
                GamePlay.tries_count,
                GamePlay.discount_pct,
                func.coalesce(GamePlay.deck_sold, 0),
                GamePlay.id,
                GamePlay.created_at,
            )
            .join(User, User.id == GamePlay.user_id)
            .where(GamePlay.created_at >= since, won, ~trial.exists())
            .order_by(GamePlay.created_at.desc(), GamePlay.id.desc())
            .limit(limit)
        )
        return [
            (str(name), int(v), int(t), int(d), int(k), int(i), at)
            for name, v, t, d, k, i, at in (await self.session.execute(stmt)).all()
        ]

    async def has_free_play(self, user_id: int, day: str) -> bool:
        """The user has used the free try of `day`: there is one for all the games."""
        stmt = select(GamePlay.id).where(GamePlay.user_id == user_id, GamePlay.day == day)
        return await self.session.scalar(stmt.limit(1)) is not None

    async def bought_count(self, user_id: int) -> int:
        """The plays of the user on bought tries, all the pool games together."""
        stmt = select(func.count(GamePlay.id)).where(
            GamePlay.user_id == user_id, GamePlay.source == "bought", pool_plays()
        )
        return int(await self.session.scalar(stmt) or 0)

    async def last_play(self, user_id: int, game_id: int | None = None) -> GamePlay | None:
        """The latest play of `game_id`; None: of the pool games («Барабаны» has its own page)."""
        stmt = select(GamePlay).where(GamePlay.user_id == user_id)
        stmt = stmt.where(pool_plays() if game_id is None else GamePlay.game_id == game_id)
        return await self.session.scalar(stmt.order_by(GamePlay.id.desc()).limit(1))

    async def stats(self, without: frozenset[int] = frozenset()) -> dict[int, GameStats]:
        """Per game id: plays (but those of `without`) and videos given, by the try spent."""
        videos = func.coalesce(func.sum(GamePlay.videos_count), 0)
        stmt = select(GamePlay.game_id, GamePlay.source, func.count(), videos)
        stmt = stmt.where(*others(GamePlay.user_id, without))
        stmt = stmt.group_by(GamePlay.game_id, GamePlay.source)
        found: dict[int, dict[str, int]] = {}
        for game_id, source, plays, videos in (await self.session.execute(stmt)).all():
            if source in PLAY_SOURCES:
                row = found.setdefault(int(game_id), {})
                row[f"{source}_plays"], row[f"{source}_videos"] = int(plays), int(videos)
        return {game_id: GameStats(**row) for game_id, row in found.items()}
