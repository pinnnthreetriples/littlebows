"""The statistics screens, the Telegram ones in Discord."""

from shop_bot.db.models.shop import User
from shop_bot.discord_ui.layout import MAX_ROWS, ROW_WIDTH, parse_custom_id
from shop_bot.discord_ui.reply import ModalSpec, Notice
from shop_bot.discord_ui.screens import screen_for
from shop_bot.repos.uow import Uow
from shop_bot.services.render import Rendered
from tests.unit.discord_ui.admin.helpers import (
    OWNER,
    adm,
    calls,
    config,
    labels,
    person,
    press,
    text_of,
)


async def modal(uow: Uow, user, cfg, packed: str) -> ModalSpec:
    reply = await press(uow, user, cfg, packed)
    assert isinstance(reply, ModalSpec), reply
    return reply


def fits_discord(screen: Rendered) -> None:
    assert len(screen.rows) <= MAX_ROWS
    assert all(0 < len(row) <= ROW_WIDTH for row in screen.rows)
    ids = calls(screen)
    assert len(ids) == len(set(ids))
    assert all(parse_custom_id(i) is not None for i in ids)


async def add_telegram_user(uow: Uow, user_id: int = 555, name: str = "Bob") -> User:
    user = User(id=user_id, first_name=name, username=name.lower())
    uow.add(user)
    await uow.flush()
    return user


async def test_statistics_screens_are_the_telegram_ones(uow: Uow) -> None:
    cfg, owner = config(), await person(uow, OWNER)
    await add_telegram_user(uow)
    main = await press(uow, owner, cfg, adm("stats"))
    assert text_of(main).startswith("📊 Статистика") and "👥 Пользователей 2" in text_of(main)
    assert "t.me/shop_test_bot?start=vk_october" in text_of(main)
    assert isinstance(main, Rendered)
    fits_discord(main)  # the period that is on and «Обновить» used one id twice
    assert "📈 Воронка" in labels(main)
    for section in ("st_cash", "st_vid", "st_game", "st_new", "st_act", "st_promo", "st_fun"):
        page = await press(uow, owner, cfg, adm(section, "list", 0, 1, "all"))
        assert isinstance(page, Rendered), section
        fits_discord(page)
        assert any("Всего" in label for label in labels(page))
    site = await press(uow, owner, cfg, adm("st_site", "list", 0, 1, "d7"))
    assert isinstance(site, Rendered) and text_of(site).startswith("🌐 Сайт 📅 7 дней")
    fits_discord(site)
    funnel = await press(uow, owner, cfg, adm("st_fun", "list", 0, 1, "all"))
    assert "👥 Пришли 1" in text_of(funnel)  # Bob; the owner is a Discord user
    assert isinstance(funnel, Rendered)
    fits_discord(funnel)  # the step buttons are joined into the five rows
    assert "🎮 0" in labels(funnel)
    people = await press(uow, owner, cfg, adm("st_fwho", "list", 0, 1, "all.free.n"))
    assert isinstance(people, Rendered)
    fits_discord(people)
    assert "❌ Не сделали 1 человек" in text_of(people) and "👤 @bob" in text_of(people)
    new = await press(uow, owner, cfg, adm("st_new", "list", 0, 1, "all"))
    assert "@bob" in text_of(new)
    kind = await press(uow, owner, cfg, adm("st_cash", "kind", 0, 1, "all.a"))
    assert isinstance(kind, Rendered)
    fits_discord(kind)


async def test_the_statistics_buttons_all_open_something(uow: Uow) -> None:
    cfg, owner = config(), await person(uow, OWNER)
    main = await press(uow, owner, cfg, adm("stats"))
    for packed in dict.fromkeys(calls(main)):
        parsed = parse_custom_id(packed)
        assert parsed is not None and parsed[0] == "adm"
        reply = await screen_for(uow, parsed, owner, cfg)
        assert isinstance(reply, Rendered)


async def test_an_unknown_order_is_told_not_crashed(uow: Uow) -> None:
    owner = await person(uow, OWNER)
    reply = await press(uow, owner, config(), adm("order", "card", 99))
    assert isinstance(reply, Notice) and "не найден" in reply.text


async def test_a_heleket_payment_is_in_the_money_screens(uow: Uow) -> None:
    from shop_bot.db.models.invoices import Invoice
    from shop_bot.services.lifetime import utc_now

    cfg, owner = config(), await person(uow, OWNER)
    guest = await person(uow, OWNER + 1, "Cleo")
    now = utc_now()
    uow.add(
        Invoice(
            user_id=guest.id,
            kind="video",
            item=1,
            method="heleket",
            status="paid",
            stars=0,
            cents=250,
            created_at=now,
            paid_at=now,
        )
    )
    await uow.flush()
    cash = await press(uow, owner, cfg, adm("st_cash", "list", 0, 1, "all.a"))
    assert "$2.50 Heleket" in text_of(cash) and "@cleo" in text_of(cash)
    main = await press(uow, owner, cfg, adm("stats"))
    assert "$2.5" in text_of(main)
