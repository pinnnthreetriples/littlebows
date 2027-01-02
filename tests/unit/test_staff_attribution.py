"""Unit tests for staff link codes, multi-channel attribution, guest merge safety, and CSV."""

import hashlib
import hmac
import json
import time
from datetime import datetime
from urllib.parse import urlencode
from zoneinfo import ZoneInfo

import pytest

from shop_bot.db.models.invoices import Invoice
from shop_bot.db.models.shop import User
from shop_bot.repos.uow import Uow
from shop_bot.services import web_guests
from shop_bot.services.errors import Notice
from shop_bot.services.staff.accounting import record_sale
from shop_bot.services.staff.attribution import attribute_entry, record_web_visit
from shop_bot.services.staff.codes import (
    bot_link,
    clean_code,
    is_internal_payload,
    miniapp_link,
    site_link,
    validate_code,
)
from shop_bot.services.staff.reports import (
    build_csv,
    build_report,
    buyer_alias,
    fmt_bps,
    fmt_usd,
    parse_pct_bps,
    parse_usd_micros,
    safe_cell,
)
from shop_bot.webapp.auth import validate_init_data
from tests.handlers.harness import TEST_TOKEN

T0 = datetime(2026, 12, 5, 10, 0, 0)
TZ = ZoneInfo("Europe/Moscow")


def _signed_init_data(token: str, user_id: int, start_param: str | None = None) -> str:
    fields = {
        "auth_date": str(int(time.time())),
        "user": json.dumps({"id": user_id, "first_name": "Mia", "username": "mia"}),
    }
    if start_param is not None:
        fields["start_param"] = start_param
    secret = hmac.new(b"WebAppData", token.encode(), hashlib.sha256).digest()
    check = "\n".join(f"{k}={fields[k]}" for k in sorted(fields))
    fields["hash"] = hmac.new(secret, check.encode(), hashlib.sha256).hexdigest()
    return urlencode(fields)


def test_codes_and_formatters() -> None:
    assert clean_code("  Alice_01 ") == "alice_01"
    assert clean_code("web_abc") == ""
    assert clean_code("vid_123") == ""
    assert clean_code("a") == ""
    assert is_internal_payload("play_web_123")
    assert validate_code("Partner-9") == "partner-9"
    with pytest.raises(Notice):
        validate_code("web_hack")
    with pytest.raises(Notice):
        validate_code("bad code!")
    assert bot_link("mybot", "a1") == "https://t.me/mybot?start=a1"
    assert site_link("https://shop.example/", "a1") == "https://shop.example/w/?ref=a1"
    assert miniapp_link("mybot", "a1") == "https://t.me/mybot?startapp=a1"
    assert fmt_usd(1_250_000) == "$1.25"
    assert fmt_usd(-500_000, signed=True) == "-$0.50"
    assert fmt_bps(5000) == "50%" and fmt_bps(1250) == "12.50%"
    assert parse_usd_micros("12.50") == 12_500_000 and parse_usd_micros("-1,25") == -1_250_000
    assert parse_usd_micros("abc") is None
    assert parse_pct_bps("100") == 10_000 and parse_pct_bps("12.5") == 1_250
    assert parse_pct_bps("101") is None
    assert safe_cell("=SUM(A1)") == "'=SUM(A1)"
    assert safe_cell("normal") == "normal"


def test_webapp_init_data_extracts_signed_start_param() -> None:
    raw = _signed_init_data(TEST_TOKEN, 42, start_param="promo_ivan")
    user = validate_init_data(raw, TEST_TOKEN)
    assert user.id == 42 and user.start_param == "promo_ivan"


async def test_attribution_clicks_and_web_visit_dedup(uow: Uow) -> None:
    staff = await uow.staff.create("Олег", rate_shop_bps=5000)
    link = await uow.staff.create_link(staff.id, "oleg_tg")
    uow.add(User(id=101, first_name="New"))
    uow.add(User(id=102, first_name="Old"))
    await uow.flush()
    assert (
        await attribute_entry(uow, 101, "OLEG_TG", is_new_user=True, channel="bot", now=T0) == link
    )
    assert (
        await attribute_entry(uow, 102, "oleg_tg", is_new_user=False, channel="bot", now=T0) == link
    )
    assert await uow.staff.attribution(101) is not None
    assert await uow.staff.attribution(102) is None
    assert await record_web_visit(uow, "oleg_tg", "1.2.3.4", "Mozilla/5.0", now=T0)
    assert not await record_web_visit(uow, "oleg_tg", "1.2.3.4", "Mozilla/5.0", now=T0)
    assert not await record_web_visit(uow, "oleg_tg", "1.2.3.5", "TelegramBot (preview)", now=T0)
    counts = await uow.staff.traffic_counts(staff_id=staff.id)
    assert (counts.attributed, counts.clicks_new, counts.clicks_returning, counts.web_visits) == (
        1,
        1,
        1,
        1,
    )


async def test_web_guest_merge_protects_organic_whales_and_never_deletes_ledger(uow: Uow) -> None:
    staff = await uow.staff.create("Аня", rate_shop_bps=5000, rate_games_bps=0)
    await uow.staff.create_link(staff.id, "anya_web")
    # Case 1: Guest -> brand-new TG user transfers attribution cleanly.
    g1 = await web_guests.new_guest(uow, ref_code="anya_web")
    uow.add(User(id=7001, first_name="Fresh"))
    await uow.flush()
    assert await web_guests.merge(uow, g1, 7001, user_is_new=True) is web_guests.Merged.MOVED
    attr1 = await uow.staff.attribution(7001)
    assert attr1 is not None and attr1.staff_id == staff.id and attr1.channel == "web"
    # Case 2: Guest buys before merging into an EXISTING organic TG user -> no hijack & sale flagged.
    g2 = await web_guests.new_guest(uow, ref_code="anya_web")
    uow.add(User(id=7002, first_name="OrganicWhale"))
    inv = Invoice(
        user_id=g2,
        kind="video",
        item=1,
        method="cryptobot",
        status="paid",
        stars=0,
        cents=500,
        paid_at=T0,
    )
    uow.add(inv)
    await uow.flush()
    sale = await record_sale(uow, inv, now=T0)
    assert sale is not None
    assert await web_guests.merge(uow, g2, 7002, user_is_new=False) is web_guests.Merged.MOVED
    assert await uow.staff.attribution(7002) is None
    await uow.refresh(sale)
    assert sale.review_flag == "guest_existing"


async def test_csv_export_formula_safety_and_buyer_anonymization(uow: Uow) -> None:
    staff = await uow.staff.create("=EVIL", rate_shop_bps=5000)
    link = await uow.staff.create_link(staff.id, "safe_1")
    uow.add(User(id=8001, first_name="Buyer"))
    await uow.flush()
    await attribute_entry(uow, 8001, "safe_1", is_new_user=True, channel="bot", now=T0)
    inv = Invoice(
        user_id=8001,
        kind="video",
        item=1,
        method="stars",
        status="paid",
        stars=100,
        cents=0,
        paid_at=T0,
    )
    uow.add(inv)
    await uow.flush()
    await record_sale(uow, inv, now=T0)
    entries, truncated = await uow.staff_reports.entries_for_csv(staff.id)
    assert not truncated
    report = await build_report(uow, staff, "all", T0, TZ)
    assert report.money.sales_count == 1 and report.by_goods["video"][1] == 650_000
    salt = TEST_TOKEN
    owner_csv = build_csv(
        entries, {link.id: link.code}, T0, TZ, reveal_buyers=True, secret=salt
    ).decode("utf-8-sig")
    staff_csv = build_csv(
        entries, {link.id: link.code}, T0, TZ, reveal_buyers=False, secret=salt
    ).decode("utf-8-sig")
    assert "8001" in owner_csv
    assert "8001" not in staff_csv
    assert buyer_alias(salt, staff.id, 8001) in staff_csv
