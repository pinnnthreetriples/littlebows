from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.content import Button, Screen, Setting
from shop_bot.db.models.games import Game, GamePrize, GameTier
from shop_bot.db.models.reels import KIND as REELS
from shop_bot.db.models.room import RoomSector
from shop_bot.db.models.scenarios import NewbieScenario
from shop_bot.db.models.tariffs import FullAccessTariff
from shop_bot.repos.games import POOL_GAME
from shop_bot.services import seed_data as data
from shop_bot.services import seed_reels
from shop_bot.services.games.scenarios import SEEDED
from shop_bot.services.i18n import BASE, LANGS, catalog
from shop_bot.services.seed_wallet import ROOM_SECTORS


async def seed(session: AsyncSession) -> None:
    await _seed_screens(session)
    await _seed_translations(session)
    await _seed_games(session)
    await _seed_scenarios(session)
    await _seed_room(session)
    await _seed_tariffs(session)
    await _seed_visits_since(session)
    await _seed_since(session, data.NEWBIE_PINGS_SINCE)
    await _seed_since(session, data.DAY_VISITS_SINCE)
    await session.commit()


async def _seed_screens(session: AsyncSession) -> None:
    existing = set((await session.scalars(select(Screen.key))).all())
    for key, spec in data.SCREENS.items():
        if key in existing:
            continue
        screen = Screen(key=key, title=spec["title"], text=spec["text"], entities=[])
        screen.buttons = [
            Button(
                row=r,
                pos=p,
                text=btn["text"],
                action=btn["action"],
                style=btn["style"],
                icon_emoji_id=btn.get("icon"),
            )
            for r, row in enumerate(spec["rows"])
            for p, btn in enumerate(row)
        ]
        session.add(screen)
    await session.flush()


async def _seed_games(session: AsyncSession) -> None:
    """A game that does not exist yet comes on; the wheel comes with the prize pool every game
    draws from (seed_data.PRIZES), so it is made once."""
    existing = set((await session.scalars(select(Game.kind))).all())
    for sort, (kind, title) in enumerate(data.GAMES, start=1):
        if kind in existing:
            continue
        game = Game(kind=kind, title=title, enabled=True, sort=sort)
        session.add(game)
        await session.flush()
        if kind == POOL_GAME:
            await _seed_pool(session, game)
    if REELS not in existing:  # closed until the owner opens it (services/games/reels/)
        session.add(Game(kind=REELS, title="Барабаны", enabled=False, sort=len(data.GAMES) + 1))
        session.add_all(seed_reels.prizes())
    await session.flush()


async def _seed_pool(session: AsyncSession, game: Game) -> None:
    tier = GameTier(game_id=game.id, level=1, title=data.TIER_TITLE)
    session.add(tier)
    await session.flush()
    session.add_all(
        GamePrize(tier_id=tier.id, videos_count=videos, weight=weight, paid_weight=paid_w)
        for (videos, weight), paid_w in zip(data.PRIZES, data.PAID_WEIGHTS, strict=True)
    )
    session.add_all(
        GamePrize(tier_id=tier.id, videos_count=0, tries_count=tries, weight=w, paid_weight=paid_w)
        for (tries, w), paid_w in zip(data.TRY_PRIZES, data.TRY_PAID_WEIGHTS, strict=True)
    )


async def _seed_scenarios(session: AsyncSession) -> None:
    """The newbies' scenarios, when there are none (the migration made them for older bases)."""
    if await session.scalar(select(NewbieScenario.id).limit(1)) is not None:
        return
    session.add_all(
        NewbieScenario(title=title, steps=list(steps), enabled=enabled)
        for title, steps, enabled in SEEDED
    )
    await session.flush()


async def _seed_room(session: AsyncSession) -> None:
    """The room's star wheel, when it has no sectors (the migration made them for older bases)."""
    if await session.scalar(select(RoomSector.id).limit(1)) is not None:
        return
    session.add_all(
        RoomSector(id=n, stars=stars, weight=weight)
        for n, (stars, weight) in enumerate(ROOM_SECTORS, start=1)
    )
    await session.flush()


async def _seed_tariffs(session: AsyncSession) -> None:
    """The placeholder tariffs, once: a tariff the owner deletes does not come back."""
    if await session.get(Setting, data.TARIFFS_SEEDED) is not None:
        return
    session.add_all(
        FullAccessTariff(position=n, name=name, description=data.TARIFF_DESCRIPTION)
        for n, name in enumerate(data.TARIFFS, start=1)
    )
    session.add(Setting(key=data.TARIFFS_SEEDED, value="1"))
    await session.flush()


async def _seed_visits_since(session: AsyncSession) -> None:
    """When the visits to the sections began to be recorded: set on the first start only."""
    if await session.get(Setting, data.VISITS_SINCE) is None:
        now = datetime.now(UTC).replace(tzinfo=None)
        session.add(Setting(key=data.VISITS_SINCE, value=now.isoformat()))
        await session.flush()


async def _seed_since(session: AsyncSession, key: str) -> None:
    """The moment a feature first started (ISO, naive UTC): set on the first start only."""
    if await session.get(Setting, key) is None:
        now = datetime.now(UTC).replace(tzinfo=None)
        session.add(Setting(key=key, value=now.isoformat()))
        await session.flush()


async def _seed_translations(session: AsyncSession) -> None:
    """Gives default screens and buttons the shipped translations a language does not have yet.

    A screen whose Russian text the admin has changed keeps no stale translation of the old one."""
    for screen in (await session.scalars(select(Screen))).all():
        spec = data.SCREENS.get(screen.key)
        default = spec.get("text") if spec else None
        for lang in LANGS:
            if lang == BASE:
                continue
            shipped = catalog(lang)
            text = shipped["screens"].get(screen.key)
            if text and lang not in (screen.texts or {}) and screen.text == default:
                screen.texts = {**(screen.texts or {}), lang: {"text": text, "entities": []}}
            for button in screen.buttons:
                label = shipped["buttons"].get(button.text)
                if label and lang not in (button.texts or {}):
                    button.texts = {**(button.texts or {}), lang: label}
    await session.flush()
