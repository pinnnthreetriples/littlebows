from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.catalog import Product, StockItem
from shop_bot.db.models.content import Button, Screen
from shop_bot.db.models.games import Game, GameTier
from shop_bot.services import seed_data as data
from shop_bot.services.entities import dump_entities
from shop_bot.services.html_text import from_html
from shop_bot.services.i18n import BASE, LANGS, catalog
from shop_bot.services.seed_copier import COPIER_SCREENS


async def seed(session: AsyncSession, demo: bool) -> None:
    await _seed_screens(session)
    await _seed_translations(session)
    await _seed_games(session)
    if demo and not await session.scalar(select(func.count()).select_from(Product)):
        await _seed_demo_products(session)
    await session.commit()


async def _seed_screens(session: AsyncSession) -> None:
    existing = set((await session.scalars(select(Screen.key))).all())
    for key, spec in {**data.SCREENS, **COPIER_SCREENS}.items():
        if key in existing:
            continue
        text, entities = from_html(spec["html"]) if "html" in spec else (spec["text"], [])
        screen = Screen(key=key, title=spec["title"], text=text, entities=dump_entities(entities))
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
    existing = set((await session.scalars(select(Game.kind))).all())
    for sort, (kind, title) in enumerate(data.GAMES, start=1):
        if kind in existing:
            continue
        game = Game(kind=kind, title=title, enabled=False, sort=sort)
        session.add(game)
        await session.flush()
        session.add_all(
            GameTier(game_id=game.id, level=level, title=name, price_cents=cents)
            for level, (name, cents) in enumerate(data.GAME_TIERS, start=1)
        )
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


async def _seed_demo_products(session: AsyncSession) -> None:
    for n in range(1, data.DEMO_PRODUCTS + 1):
        auto = n % 2 == 1
        product = Product(
            name=f"Товар {n}",
            description=f"Товар {n}. Описание, которое заполняется в админке.",
            entities=[],
            price_cents=100 * n,
            delivery="auto" if auto else "manual",
            sort=n,
        )
        session.add(product)
        await session.flush()
        if auto:
            session.add_all(
                StockItem(product_id=product.id, content=f"DEMO-{n}-{k}") for k in range(1, 4)
            )
