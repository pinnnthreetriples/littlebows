"""The prizes «Барабаны» start with obey the rules of their own editor on a fresh database, and the
approved production «Средний» table obeys them under production room terms."""

import pytest

from shop_bot.db.models.reels import ReelPrize
from shop_bot.repos.uow import Uow
from shop_bot.services.games.policy import BOUGHT
from shop_bot.services.games.reels import editor, terms
from shop_bot.services.games.reels.economics import FREE, average, returned
from shop_bot.services.seed_reels import FIELDS, PRIZES, PROD_PRIZES
from tests.reels_setup import no_prizes

# Production «Средний» room wheel (average 45.1 stars/key) and 20-star try price
PROD_SECTORS = [
    (30, 680),
    (40, 250),
    (75, 20),
    (100, 20),
    (200, 12),
    (300, 6),
    (500, 10),
    (1_000, 2),
]
PROD_PRICE = 20


async def test_a_new_shop_has_them_and_the_game_is_closed(uow: Uow) -> None:
    prizes = await uow.reels.prizes.all()
    assert [tuple(getattr(p, f) for f in editor.FIELDS) for p in prizes] == list(PRIZES)
    assert (sum(p.weight for p in prizes), sum(p.paid_weight for p in prizes)) == (100_000,) * 2
    assert await uow.settings.get("reels_enabled") == "0"
    await editor.set_switch(uow, True)  # fresh DB (price=25, key_stars=120.9) opens cleanly


async def test_the_editor_would_take_every_one(uow: Uow) -> None:
    """The coupon and discount, worth nothing, go in before the stars: until then the gears, which
    take a small prize for every empty spin, would have nothing but stars to give."""
    await no_prizes(uow)
    order = sorted(PRIZES, key=lambda row: ("empty", "coupon", "discount", row[0]).index(row[0]))
    for kind, amount, symbol, length, rows, weight, paid_weight in order:
        await editor.add_prize(uow, kind, amount, symbol, length, rows, weight, paid_weight)


async def test_what_a_try_gives_back(uow: Uow) -> None:
    look = await editor.outlook(uow, await uow.reels.prizes.all())
    assert look.plain == pytest.approx({BOUGHT: 0.4309, FREE: 0.1337}, abs=1e-4)
    assert look.geared == pytest.approx({BOUGHT: 0.4844, FREE: 0.1991}, abs=1e-4)
    assert look.bought.stars == pytest.approx(8.15)
    assert look.bought.tries == pytest.approx(0.12)
    assert look.bought.videos == pytest.approx(0.011)
    assert 1 - look.free.hit == pytest.approx(0.538)


async def test_production_medium_profile_obeys_all_limits(uow: Uow) -> None:
    """Approved Variant B production table at price=20, key_stars=45.1 stays under MAX_FREE (25%)
    and MAX_RTP (76.5%) with gears on, both with coupon open and with coupon closed."""
    await no_prizes(uow)
    prizes = [ReelPrize(**dict(zip(FIELDS, row, strict=True))) for row in PROD_PRIZES]
    uow.session.add_all(prizes)
    await uow.wallet.set_sectors(PROD_SECTORS)
    await uow.settings.set(terms.PRICE, str(PROD_PRICE))
    await uow.commit()

    assert (sum(p.weight for p in prizes), sum(p.paid_weight for p in prizes)) == (100_000,) * 2
    assert any(p.kind == "stars" and p.amount == 10 for p in prizes)
    assert not any(p.kind == "stars" and p.amount == 15 for p in prizes)
    await editor.set_switch(uow, True)

    key_stars = 45.1
    free_open = returned(average(prizes, FREE, gears=True), key_stars, PROD_PRICE)
    free_closed = returned(
        average(prizes, FREE, gears=True, coupon_closed=True), key_stars, PROD_PRICE
    )
    paid_open = returned(average(prizes, BOUGHT, gears=True), key_stars, PROD_PRICE)
    paid_closed = returned(
        average(prizes, BOUGHT, gears=True, coupon_closed=True), key_stars, PROD_PRICE
    )
    assert free_open == pytest.approx(0.2225, abs=1e-4) and free_open <= 0.25
    assert free_closed == pytest.approx(0.2356, abs=1e-4) and free_closed <= 0.25
    assert paid_open == pytest.approx(0.6887, abs=1e-4) and paid_open <= 0.765
    assert paid_closed == pytest.approx(0.7029, abs=1e-4) and paid_closed <= 0.765

    look = await editor.outlook(uow, await uow.reels.prizes.all())
    assert look.plain == pytest.approx({BOUGHT: 0.5760, FREE: 0.1505}, abs=1e-4)
    assert look.geared == pytest.approx({BOUGHT: 0.7029, FREE: 0.2356}, abs=1e-4)


@pytest.mark.parametrize("prod", [False, True], ids=["fresh_PRIZES", "prod_PROD_PRIZES"])
async def test_runtime_matches_economic_model_under_short_and_mixed_archives(
    uow: Uow, prod: bool
) -> None:
    """For both PRIZES and PROD_PRIZES, when an active coupon coincides with <3 videos (or mixed
    2 starter + 2 regular videos), runtime suspends gears cleanly (no star-only inflation, no
    spent try on stale catch, normal spins keep working, paused round resumes after expiry) and
    matches economics.outcome_chances / terms.share."""
    from datetime import UTC, timedelta

    from shop_bot.db.models.video_starter import VideoStarterSlot
    from shop_bot.db.models.videos import VideoLink
    from shop_bot.services import game_discount
    from shop_bot.services.games.reels import draw, economics, gears, shut, view
    from shop_bot.services.games.reels import spin as spin_mod
    from shop_bot.services.games.reels.gears import Catch, GearsGone, GearsPaused
    from tests.reels_setup import NOW, USER, past, player, run, setup

    rows = [
        ReelPrize(**dict(zip(FIELDS, row, strict=True)))
        for row in (PROD_PRIZES if prod else PRIZES)
    ]
    await setup(uow, *rows, links=2, game_tries=10)
    if prod:
        await uow.settings.set(terms.PRICE, str(PROD_PRICE))
        await uow.wallet.set_sectors(PROD_SECTORS)
    await uow.settings.set("reels_big_stars", "500")
    await uow.settings.set("reels_fund_pct", "65")
    await uow.settings.set("reels_gears_enabled", "1")
    prev = await past(uow, cost=2000, offers=True, at=NOW - timedelta(minutes=1))
    round_id = prev.play_id
    play_row = await uow.games.play_by_id(round_id)
    assert play_row is not None
    await game_discount.grant(uow, play_row, 20, NOW - timedelta(minutes=1))
    await uow.commit()

    cur_terms = await terms.terms_now(uow)
    # 1. Check short archive (links=2) AND mixed pool (2 starter + 2 regular = 4 total)
    for stage in ("short2", "mixed2x2"):
        if stage == "mixed2x2":
            s1, s2 = (
                VideoLink(url="https://t.me/v/s1", channel_role="starter"),
                VideoLink(url="https://t.me/v/s2", channel_role="starter"),
            )
            uow.add(s1)
            uow.add(s2)
            await uow.flush()
            uow.add(VideoStarterSlot(position=0, link_id=s1.id))
            uow.add(VideoStarterSlot(position=1, link_id=s2.id))
            await uow.commit()
        prizes, gone = await spin_mod._prizes(uow, USER)
        for source in (BOUGHT, FREE):
            c = await shut.shut_now(uow, prizes, gone, USER, source, NOW, UTC)
            w = draw.open_weights(prizes, source, gone=c.archive, held=c.held)
            assert w is not None and not gears.eligible(prizes, w, source)
            chances = economics.outcome_chances(
                prizes, source, gone=c.archive, held=c.held, coupon_closed=c.coupon, gears=True
            )
            avg = economics.average_for(
                prizes, source, gone=c.archive, held=c.held, coupon_closed=c.coupon, gears=True
            )
            share = economics.returned(avg, cur_terms.key_stars, cur_terms.price)
            max_share = cur_terms.share(prizes, source)
            assert share is not None and max_share is not None
            assert share <= max_share + 1e-9
            assert share <= terms.LIMITS[source] + 1e-9
            assert sum(chances) == pytest.approx(1.0)
        # Paused round is reported with paused=True so the client keeps caught gears without applying them
        assert await view.gears_json(uow, USER, NOW) == {
            "round": round_id,
            "all": gears.ALL,
            "step": gears.STEP,
            "paused": True,
        }

    # Stale catch=8 raises GearsPaused (distinct from GearsGone) without spending a try or dropping the round
    tries_before = (await player(uow)).game_tries
    with pytest.raises(GearsPaused):
        await run(uow, "stale-catch", catch=Catch(round_id, 8))
    assert (await player(uow)).game_tries == tries_before
    # Normal spin (no catch) succeeds and does NOT offer a new round while both are closed
    normal = await run(uow, "normal-no-gears")
    made = await uow.reels.spins.of_play(normal.play_id)
    assert made is not None and not made.offers
    # After the 24h coupon expires, the paused round resumes cleanly and 8/8 awards a small prize
    after = NOW + timedelta(hours=25)
    assert await view.gears_json(uow, USER, after) == {
        "round": round_id,
        "all": gears.ALL,
        "step": gears.STEP,
    }
    resumed = await run(uow, "resumed-gears", now=after, catch=Catch(round_id, 8))
    assert resumed.kind != "empty"
    # Once consumed, the round disappears (gears_json -> None) and cannot be reused
    assert await view.gears_json(uow, USER, after) is None
    with pytest.raises(GearsGone):
        await run(uow, "reused-gears", now=after, catch=Catch(round_id, 8))
