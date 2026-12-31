"""Every kind of action of an admin leaves exactly one row in the journal, with that admin; what
was refused, or changed nothing, leaves none (services/admin_journal.py)."""

import pytest
from aiogram import Bot
from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.games import GamePrize
from shop_bot.db.models.room import Payout
from shop_bot.db.models.shop import PromoCode, User
from shop_bot.db.models.tariffs import FullAccessTariff
from shop_bot.handlers.admin.common import adm
from shop_bot.repos.uow import Uow
from shop_bot.services.notices import rules
from shop_bot.services.repeat import manage, runner
from tests.handlers.harness import ADMIN_ID, TEST_TOKEN, USER_ID, Chatter, RecordingSession
from tests.journal_rows import journal
from tests.unit.stars_fakes import LINKS
from tests.video_stock import stock

HELPER = 77  # an admin who is not the main one
ITEM = 901  # the id of the payout, the tariff, the code and the prize
SECRET_LINK = "https://mega.nz/folder/hidden#key"  # noqa: S105 - a made-up link
ANNA = f"@anna (id {USER_ID})"

# name -> (what the admin presses «:» or types, the row without the admin)
MAIN = {
    "sent": ([adm("payouts", "sent", ITEM)], ("payout_sent", f"{ANNA}, 120 ⭐", "", "")),
    "back": ([adm("payouts", "reject", ITEM)], ("payout_back", f"{ANNA}, 120 ⭐", "", "")),
    "payout ban": (
        [adm("payouts", "ban", ITEM), adm("payouts", "banok", ITEM)],
        ("payout_ban", f"{ANNA}, 120 ⭐", "", ""),
    ),
    "new admin": (
        [adm("admins", "add"), f"={USER_ID}"],
        ("admin_add", ANNA, "", ""),
    ),
    "stars off": (
        [adm("settings", "toggle", value="stars_enabled")],
        ("setting", "Оплата звёздами", "включено", "выключено"),
    ),
    "invoice": (
        [adm("settings", "edit", value="invoice_minutes"), "=30"],
        ("setting", "Сколько минут действует счёт", "60", "30"),
    ),
    "video price": (
        [adm("video_prices", "set", value="video_price_cents"), "=1.20"],
        ("setting", "Цена видео", "$1", "$1.20"),
    ),
    "try price": (
        [adm("games", "price_stars"), "=30"],
        ("setting", "Цена попытки", "25 ⭐", "30 ⭐"),
    ),
    "tariff price": (
        [adm("tariffs", "stars", ITEM), "=700"],
        ("tariff_edit", "«Всё»: цена", "500 ⭐", "700 ⭐"),
    ),
    "tariff dollars": (
        [adm("tariffs", "cents", ITEM), "=12"],
        ("tariff_edit", "«Всё»: цена", "$9", "$12"),
    ),
    "pool limit": (
        [adm("starspool", "limit"), "=10000"],
        ("setting", "Лимит звёзд на одного бота", "без лимита", "10000"),
    ),
    "cloud": (
        [adm("cloud", "ask", value="password"), "=very-secret-password"],
        ("setting", "Аккаунт Облака Mail.ru", "", "изменено"),
    ),
}
ANY = {
    "ban": ([adm("users", "ban", USER_ID)], ("ban", ANNA, "", "")),
    "videos": ([adm("users", "videos", USER_ID), "=2"], ("videos", f"{ANNA}, 2 шт.", "", "")),
    "tries": ([adm("users", "tries", USER_ID), "=3"], ("tries", f"{ANNA}, 3 шт.", "", "")),
    "code off": (
        [adm("promo", "toggle", ITEM)],
        ("promo_edit", "SALE", "включён", "выключен"),
    ),
    "code percent": (
        [adm("promow", "set", ITEM, value="percent=50")],
        ("promo_edit", "SALE: скидка", "25%", "50%"),
    ),
    "code limit": (
        [adm("promow", "set", ITEM, value="uses=inf")],
        ("promo_edit", "SALE: всего использований", "10", "без лимита"),
    ),
    "code gone": ([adm("promo", "delok", ITEM)], ("promo_delete", "SALE, 25%", "", "")),
    "tariff new": ([adm("tariffs", "add"), "=Новый"], ("tariff_add", "«Новый»", "", "")),
    "tariff name": (
        [adm("tariffs", "name", ITEM), "=Архив"],
        ("tariff_edit", "«Архив»: название", "Всё", "Архив"),
    ),
    "tariff link": (
        [adm("tariffs", "url", ITEM), f"={SECRET_LINK}"],
        ("tariff_edit", "«Всё»: ссылка", "", "изменено"),
    ),
    "tariff text": (
        [adm("tariffs", "text", ITEM), "=Тайное описание"],
        ("tariff_edit", "«Всё»: описание", "", "изменено"),
    ),
    "tariff off": (
        [adm("tariffs", "toggle", ITEM)],
        ("tariff_edit", "«Всё»: продажа", "включена", "выключена"),
    ),
    "tariff gone": ([adm("tariffs", "del", ITEM)], ("tariff_delete", "«Всё»", "", "")),
    "game for all": (
        [adm("games", "streak")],
        ("setting", "Подарки за дни подряд", "включено", "выключено"),
    ),
    "prize weight": (
        [adm("gprize", "weight", ITEM), "=7"],
        (
            "prize_edit",
            "«Подарок»",
            "3 видео, вес 5, для купленных 5",
            "3 видео, вес 7, для купленных 5",
        ),
    ),
    "prize name": (
        [adm("gprize", "title", ITEM), "=Клад"],
        ("prize_edit", "3 видео: название", "Подарок", "Клад"),
    ),
    "prize gone": (
        [adm("gprize", "delok", ITEM)],
        ("prize_delete", "«Подарок»: 3 видео, вес 5, для купленных 5", "", ""),
    ),
    "repeat on": (
        [adm("repeat", "toggle", 1)],
        ("repeat_edit", "«Акция»", "на паузе", "включена"),
    ),
    "repeat gone": ([adm("repeat", "delok", 1)], ("repeat_delete", "«Акция»", "", "")),
    "notice discount": (
        [adm("notices", "field", 1, value="promo_value"), "=30"],
        ("notice_edit", "«Скидка новичкам»: Скидка", "50%", "30%"),
    ),
    "notice on": (
        [adm("notices", "toggle", 1)],
        ("notice_edit", "«Скидка новичкам»", "выключено", "включено"),
    ),
    "notice gone": (
        [adm("notices", "delok", 1)],
        ("notice_delete", "«Скидка новичкам»", "", ""),
    ),
    "links": (
        [adm("video_archive", "add"), "=https://mega.nz/file/new#key"],
        ("archive", "добавлено видео: 1", "", ""),
    ),
    "links gone": (
        [adm("video_archive", "del"), f"={LINKS[0]}"],
        ("archive", "удалено видео: 1", "", ""),
    ),
}


@pytest.fixture
def config() -> Settings:
    return Settings(bot_token=TEST_TOKEN, admin_ids=(ADMIN_ID, HELPER), auto_translate=False)


@pytest.fixture(autouse=True)
async def goods(sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(runner, "kick", lambda *_: None)  # no send in the background
    async with sessionmaker() as session:
        uow = Uow(session)
        uow.add(User(id=USER_ID, first_name="Анна", username="anna"))
        uow.add(Payout(id=ITEM, user_id=USER_ID, amount=120, status="new", request_id="pay-req-1"))
        uow.add(
            FullAccessTariff(
                id=ITEM, name="Всё", url="https://x.test/old", price_stars=500, price_cents=900
            )
        )
        uow.add(PromoCode(id=ITEM, code="SALE", percent=25, scopes=["video"], max_uses=10))
        tier = await uow.games.main_tier()
        prize = GamePrize(tier_id=tier.id, videos_count=3, weight=5, paid_weight=5, title="Подарок")
        prize.id = ITEM
        uow.add(prize)
        await stock(uow, LINKS)
        content = {"kind": "text", "file_id": None, "text": "Акция", "entities": []}
        (await manage.create(uow, content)).step = 0  # type: ignore[arg-type]
        await rules.create(uow)
        await uow.commit()


@pytest.fixture
async def helper(dp, bot: Bot) -> Chatter:
    assert isinstance(bot.session, RecordingSession)
    return Chatter(dp, bot, bot.session, HELPER)


async def _do(admin: Chatter, steps: list[str]) -> None:
    await admin.say("/admin")
    for step in steps:
        await (admin.say(step[1:]) if step.startswith("=") else admin.press_data(step))


@pytest.mark.parametrize("name", MAIN)
async def test_what_the_main_admin_does_leaves_one_row(
    admin: Chatter, sessionmaker: async_sessionmaker, name: str
) -> None:
    steps, row = MAIN[name]
    await _do(admin, steps)
    assert await journal(sessionmaker) == [(ADMIN_ID, *row)]


@pytest.mark.parametrize("name", MAIN)
async def test_the_same_refused_to_another_admin_leaves_none(
    helper: Chatter,
    sessionmaker: async_sessionmaker,
    caplog: pytest.LogCaptureFixture,
    name: str,
) -> None:
    caplog.set_level("INFO")
    await _do(helper, MAIN[name][0][:1])
    assert await journal(sessionmaker) == []
    assert f"Admin {HELPER} was refused" in caplog.text


@pytest.mark.parametrize("name", ANY)
async def test_what_any_admin_does_leaves_one_row(
    helper: Chatter, sessionmaker: async_sessionmaker, name: str
) -> None:
    steps, row = ANY[name]
    await _do(helper, steps)
    assert await journal(sessionmaker) == [(HELPER, *row)]


@pytest.mark.parametrize("action", ["sent", "reject", "ban", "banok"])
async def test_a_payout_that_was_handled_leaves_no_second_row(
    admin: Chatter, sessionmaker: async_sessionmaker, action: str
) -> None:
    await _do(admin, [adm("payouts", "sent", ITEM), adm("payouts", action, ITEM)])
    assert [row[1] for row in await journal(sessionmaker)] == ["payout_sent"]


@pytest.mark.parametrize(
    "steps",
    [
        [adm("users", "ban", ADMIN_ID)],  # an admin is never blocked
        [adm("users", "videos", USER_ID), "=много"],
        [adm("tariffs", "name", ITEM), "=Всё"],  # the same name
        [adm("promow", "set", ITEM, value="percent=25")],
        [adm("notices", "field", 1, value="promo_value"), "=50"],
    ],
)
async def test_what_was_refused_or_changed_nothing_leaves_none(
    helper: Chatter, sessionmaker: async_sessionmaker, steps: list[str]
) -> None:
    async with sessionmaker() as session:
        session.add(User(id=ADMIN_ID, first_name="Главный"))
        await session.commit()
    await _do(helper, steps)
    assert await journal(sessionmaker) == []


async def test_a_new_code_and_the_way_back_of_a_ban(
    helper: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _do(helper, [adm("promow", "new"), "=NEWCODE"])
    for value in ("percent=10", "uses=inf", "per_user=1", "expiry=none"):
        if value.startswith("uses"):
            await helper.press_data(adm("promow", "scopes_ok"))
        await helper.press_data(adm("promow", "set", value=value))
    assert await journal(sessionmaker) == []  # a draft is nobody's news
    await helper.press_data(adm("promow", "create"))
    await helper.press_data(adm("users", "ban", USER_ID))
    await helper.press_data(adm("users", "unban", USER_ID))
    rows = await journal(sessionmaker)
    assert [row[:3] for row in rows] == [
        (HELPER, "promo_add", "NEWCODE, 10%"),
        (HELPER, "ban", ANNA),
        (HELPER, "unban", ANNA),
    ]
    async with sessionmaker() as session:
        assert await session.scalar(select(PromoCode).where(PromoCode.code == "NEWCODE"))
