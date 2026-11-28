"""«🍀 Зона удачи» in Discord: the numbered games and prizes, the values typed in modals."""

from shop_bot.discord_ui.admin.forms import PREFIX
from shop_bot.discord_ui.reply import ModalSpec, Notice
from shop_bot.discord_ui.screens import modal_for
from shop_bot.repos.uow import Uow
from shop_bot.services.games.limits import caps
from shop_bot.services.games.reminder import reminder_hour
from shop_bot.services.games.tries import price
from shop_bot.services.render import Rendered
from tests.unit.discord_ui.admin.helpers import (
    OWNER,
    adm,
    calls,
    config,
    fits_discord,
    labels,
    person,
    press,
    submit,
    text_of,
)


async def modal(uow: Uow, user, packed: str) -> ModalSpec:
    reply = await press(uow, user, config(), packed)
    assert isinstance(reply, ModalSpec), reply
    return reply


async def test_the_games_are_a_numbered_list_with_the_settings_beside(uow: Uow) -> None:
    owner = await person(uow, OWNER)
    games = await uow.games.games()
    page = await press(uow, owner, config(), adm("games"))
    assert isinstance(page, Rendered)
    assert f"1. {'✅' if games[0].enabled else '⛔'} {games[0].title}" in page.text
    assert labels(page)[0] == "1"
    assert adm("games", "item", games[0].id) in calls(page)
    assert any(label.startswith("⭐ Цена попытки") for label in labels(page))
    assert any(label.startswith("🎬 Видео в неделю") for label in labels(page))
    fits_discord(page)


async def test_a_game_is_renamed_and_switched_with_its_name_shown(uow: Uow) -> None:
    owner, cfg = await person(uow, OWNER), config()
    game = (await uow.games.games())[0]
    card = await press(uow, owner, cfg, adm("games", "item", game.id))
    assert isinstance(card, Rendered) and "Нажмите номер приза" in card.text
    fits_discord(card)
    spec = await modal(uow, owner, adm("games", "title", game.id))
    assert spec.name == PREFIX + "game_title" and spec.arg == game.id
    assert spec.inputs[0].default == game.title
    renamed = await submit(uow, owner, cfg, spec, "Колесо дня")
    assert "Колесо дня" in text_of(renamed) and game.title == "Колесо дня"
    bad = await submit(uow, owner, cfg, spec, "н" * 40)
    assert isinstance(bad, Notice) and "Попробуйте ещё раз" in bad.text
    before = game.enabled
    await press(uow, owner, cfg, adm("games", "toggle", game.id))
    assert game.enabled is not before


async def test_the_price_of_a_try_the_reminder_and_the_limits_are_modals(uow: Uow) -> None:
    owner, cfg = await person(uow, OWNER), config()
    stars = await modal(uow, owner, adm("games", "price_stars"))
    shown = await submit(uow, owner, cfg, stars, "7")
    assert (await price(uow))[1] == 7 and isinstance(shown, Rendered)
    usd = await modal(uow, owner, adm("games", "price_usd"))
    await submit(uow, owner, cfg, usd, "1,5")
    assert (await price(uow))[0] == 150
    hour = await modal(uow, owner, adm("games", "remind_hour"))
    await submit(uow, owner, cfg, hour, "9")
    assert await reminder_hour(uow) == 9
    cap = await modal(uow, owner, adm("games", "cap_videos"))
    assert cap.name == PREFIX + "game_cap.week_videos"
    await submit(uow, owner, cfg, cap, "12")
    assert (await caps(uow)).week_videos == 12
    bad = await submit(uow, owner, cfg, cap, "много")
    assert isinstance(bad, Notice)
    for action in ("remind", "streak"):
        assert isinstance(await press(uow, owner, cfg, adm("games", action)), Rendered)


async def test_a_prize_is_added_with_one_form_and_edited_with_others(uow: Uow) -> None:
    owner, cfg = await person(uow, OWNER), config()
    game = (await uow.games.games())[0]
    tier = await uow.games.main_tier(game.id)
    before = len(await uow.games.prizes(tier.id))
    new = await modal(uow, owner, adm("games", "padd", game.id))
    assert new.name == PREFIX + "prize_new_videos" and [i.key for i in new.inputs] == [
        "value",
        "weight",
    ]
    bad = await press_form(uow, owner, new, {"value": "3", "weight": "0"})
    assert isinstance(bad, Notice)
    added = await press_form(uow, owner, new, {"value": "3", "weight": "20"})
    assert isinstance(added, Rendered)
    prizes = await uow.games.prizes(tier.id)
    assert len(prizes) == before + 1
    prize = max(prizes, key=lambda p: p.id)
    assert (prize.videos_count, prize.weight) == (3, 20)
    assert f"{len(prizes)}. " in added.text
    fits_discord(added)
    page = await press(uow, owner, cfg, adm("gprize", "item", prize.id))
    assert isinstance(page, Rendered)
    fits_discord(page)
    weight = await modal(uow, owner, adm("gprize", "weight", prize.id))
    assert weight.inputs[0].default == "20"
    await submit(uow, owner, cfg, weight, "25")
    assert prize.weight == 25
    videos = await modal(uow, owner, adm("gprize", "videos", prize.id))
    await submit(uow, owner, cfg, videos, "попытка")
    assert (prize.videos_count, prize.tries_count) == (0, 1)
    paid = await modal(uow, owner, adm("gprize", "paid", prize.id))
    await submit(uow, owner, cfg, paid, "5")
    assert prize.paid_weight == 5
    title = await modal(uow, owner, adm("gprize", "title", prize.id))
    done = await submit(uow, owner, cfg, title, "Бонус")
    assert isinstance(done, Rendered) and prize.title == "Бонус"
    await press(uow, owner, cfg, adm("gprize", "delok", prize.id))
    assert len(await uow.games.prizes(tier.id)) == before


async def press_form(uow: Uow, user, spec: ModalSpec, values: dict[str, str]):
    return await modal_for(uow, user, spec.name, spec.arg, values, config())
