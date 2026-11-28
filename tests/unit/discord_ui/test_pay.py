"""A Discord purchase: payment screen, Heleket invoice (a fake provider), check, delivery and the
message to the buyer's DMs, free checkout at a 100% promo code, the promo form."""

from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.shop import PromoCode
from shop_bot.discord_ui.reply import ModalSpec, Notice
from shop_bot.repos.uow import Uow
from shop_bot.services.i18n import t, using
from shop_bot.services.jobs import tick
from shop_bot.services.render import Rendered
from tests.handlers.harness import TEST_TOKEN
from tests.unit.discord_ui.pay_fakes import (
    BUYER,
    CONFIG,
    FakeProvider,
    FakeSender,
    button,
    has_button,
    press,
    stock,
    submit,
)
from tests.unit.stars_fakes import recording_bot, row

CONFIRM = ("sys", "video_confirm", 1)


async def open_invoice_screen(maker: async_sessionmaker) -> tuple[Rendered, tuple[str, str, int]]:
    paying = await press(maker, CONFIRM)
    assert isinstance(paying, Rendered)
    action = button(paying, "pay_heleket")
    invoice = await press(maker, action)
    assert isinstance(invoice, Rendered)
    return invoice, action


async def test_the_payment_screen_is_heleket_in_dollars(sessionmaker: async_sessionmaker) -> None:
    await stock(sessionmaker)
    screen = await press(sessionmaker, CONFIRM)
    assert isinstance(screen, Rendered)
    assert "⭐" not in screen.text and "$1" in screen.text
    assert has_button(screen, "pay_heleket") and has_button(screen, "promo_enter")
    for absent in ("pay_stars", "pay_crypto", "pay_free", "promo_clear"):
        assert not has_button(screen, absent)


async def test_a_purchase_from_payment_to_the_message_in_the_dms(
    sessionmaker: async_sessionmaker, provider: FakeProvider, sender: FakeSender
) -> None:
    await stock(sessionmaker)
    invoice_screen, _ = await open_invoice_screen(sessionmaker)
    link = [b for r in invoice_screen.rows for b in r if b.url]
    assert [b.url for b in link] == ["https://pay.test/fake-1"]
    assert provider.created == [("inv-1", 100)]
    stored = await row(sessionmaker, 1)
    assert (stored.method, stored.external_id, stored.status) == ("heleket", "hk:fake-1", "pending")

    check = button(invoice_screen, "pay_check")
    pending = await press(sessionmaker, check)
    with using("ru"):
        assert pending == Notice(
            t("Оплата ещё не поступила. Если вы уже оплатили, подождите пару минут.")
        )

    provider.status = "paid"
    paid = await press(sessionmaker, check)
    assert isinstance(paid, Notice) and "личные сообщения" in paid.text
    assert (await row(sessionmaker, 1)).status == "delivering"  # the video is forwarded next
    again = await press(sessionmaker, check)  # a second tap gives nothing twice
    assert isinstance(again, Notice) and "личные сообщения" in again.text

    await tick(recording_bot(), sessionmaker, CONFIG)
    assert [user for user, _ in sender.sent] == [BUYER]
    assert (await row(sessionmaker, 1)).status == "delivered"
    assert "discord.com" not in sender.sent[0][1].text  # the video itself went to the DMs
    assert (await row(sessionmaker, 1)).notified_at is not None
    await tick(recording_bot(), sessionmaker, CONFIG)
    assert len(sender.sent) == 1


async def test_the_job_collects_a_payment_nobody_checked(
    sessionmaker: async_sessionmaker, provider: FakeProvider, sender: FakeSender
) -> None:
    await stock(sessionmaker)
    await open_invoice_screen(sessionmaker)
    provider.status = "paid"
    await tick(recording_bot(), sessionmaker, CONFIG)
    assert (await row(sessionmaker, 1)).status == "delivered"
    assert len(sender.sent) == 1


async def test_a_double_click_makes_one_invoice(
    sessionmaker: async_sessionmaker, provider: FakeProvider
) -> None:
    await stock(sessionmaker)
    first, action = await open_invoice_screen(sessionmaker)
    second = await press(sessionmaker, action)
    assert isinstance(second, Rendered) and second.rows == first.rows
    assert len(provider.created) == 1


async def test_no_stars_price_is_needed(
    sessionmaker: async_sessionmaker, provider: FakeProvider
) -> None:
    await stock(sessionmaker)
    async with sessionmaker() as session:
        await Uow(session).settings.set("video_price_stars", "0")
        await session.commit()
    invoice, _ = await open_invoice_screen(sessionmaker)
    assert has_button(invoice, "pay_check")
    assert (await row(sessionmaker, 1)).stars == 0


async def test_an_expired_invoice_is_closed_and_the_buyer_is_told(
    sessionmaker: async_sessionmaker, provider: FakeProvider
) -> None:
    await stock(sessionmaker)
    invoice, _ = await open_invoice_screen(sessionmaker)
    provider.status = "failed"
    answer = await press(sessionmaker, button(invoice, "pay_check"))
    assert answer == Notice(t("Срок счёта истёк. Выберите способ оплаты ещё раз."))
    assert (await row(sessionmaker, 1)).status == "expired"


async def test_heleket_that_is_not_set_up_says_so(sessionmaker: async_sessionmaker) -> None:
    await stock(sessionmaker)
    bare = Settings(bot_token=TEST_TOKEN)
    answer = await press(sessionmaker, CONFIRM, bare)
    assert answer == Notice(t("Оплата криптой пока не настроена."))
    off = await press(sessionmaker, CONFIRM)
    assert isinstance(off, Rendered)
    async with sessionmaker() as session:
        await Uow(session).settings.set("heleket_enabled", "0")
        await session.commit()
    assert await press(sessionmaker, CONFIRM) == answer


async def test_someone_elses_invoice_is_not_found(
    sessionmaker: async_sessionmaker, provider: FakeProvider
) -> None:
    await stock(sessionmaker)
    invoice, _ = await open_invoice_screen(sessionmaker)
    async with sessionmaker() as session:
        uow = Uow(session)
        other, _ = await uow.discord_users.touch(BUYER + 1, "bob", "Bob", None)
        other.lang = "ru"
        await uow.commit()
    check = button(invoice, "pay_check")
    async with sessionmaker() as session:
        uow = Uow(session)
        from shop_bot.discord_ui.screens import screen_for

        user = await uow.discord_users.get(BUYER + 1)
        assert user is not None
        stolen = await screen_for(uow, check, user, CONFIG)
    assert stolen == Notice(t("Счёт не найден. Создайте новый."))


async def add_code(maker: async_sessionmaker, percent: int, code: str = "FREE") -> None:
    async with maker() as session:
        session.add(PromoCode(code=code, percent=percent, scopes=["video"], active=True, uses=0))
        await session.commit()


async def test_the_promo_form_changes_the_prices(sessionmaker: async_sessionmaker) -> None:
    await stock(sessionmaker)
    await add_code(sessionmaker, 50, "HALF")
    paying = await press(sessionmaker, CONFIRM)
    form = await press(sessionmaker, button(paying, "promo_enter"))
    assert isinstance(form, ModalSpec) and form.name == "promo_code"
    assert [i.key for i in form.inputs] == ["code"]

    wrong = await submit(sessionmaker, form.name, form.arg, {"code": "NOPE"})
    assert isinstance(wrong, Notice)
    done = await submit(sessionmaker, form.name, form.arg, {"code": "half"})
    assert isinstance(done, Rendered)
    assert "$0.50" in done.text and has_button(done, "promo_clear")
    assert not has_button(done, "promo_enter") and has_button(done, "pay_heleket")

    cleared = await press(sessionmaker, button(done, "promo_clear"))
    assert isinstance(cleared, Rendered) and has_button(cleared, "promo_enter")
    assert "$1" in cleared.text and "$0.50" not in cleared.text


async def test_a_free_purchase_is_given_once_and_sent_to_the_dms(
    sessionmaker: async_sessionmaker, provider: FakeProvider, sender: FakeSender
) -> None:
    await stock(sessionmaker)
    await add_code(sessionmaker, 100)
    paying = await press(sessionmaker, CONFIRM)
    form = await press(sessionmaker, button(paying, "promo_enter"))
    assert isinstance(form, ModalSpec)
    free = await submit(sessionmaker, form.name, form.arg, {"code": "FREE"})
    assert isinstance(free, Rendered) and has_button(free, "pay_free")
    assert not has_button(free, "pay_heleket")

    action = button(free, "pay_free")
    done = await press(sessionmaker, action)
    assert isinstance(done, Notice) and "личные сообщения" in done.text
    stored = await row(sessionmaker, 1)
    assert (stored.method, stored.status, stored.cents) == ("promo", "delivering", 0)
    second = await press(sessionmaker, action)  # the code is taken: nothing more is given
    assert isinstance(second, Notice) and second != done
    assert provider.created == []

    await tick(recording_bot(), sessionmaker, CONFIG)
    assert len(sender.sent) == 1 and sender.sent[0][0] == BUYER
