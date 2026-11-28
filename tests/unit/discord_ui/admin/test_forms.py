"""The modals that replace the typed inputs."""

import pytest

from shop_bot.db.models.shop import User
from shop_bot.discord_ui.admin.forms import FORMS, PREFIX, spec_for
from shop_bot.discord_ui.layout import MAX_ROWS, ROW_WIDTH, parse_custom_id
from shop_bot.discord_ui.reply import ModalSpec, Notice
from shop_bot.repos.uow import Uow
from shop_bot.services.render import Rendered
from tests.unit.discord_ui.admin.helpers import (
    OWNER,
    calls,
    config,
    person,
    press,
    submit,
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


def test_every_form_has_a_handler_and_a_valid_modal() -> None:
    assert set(FORMS) >= {
        "user_find",
        "user_videos",
        "user_tries",
        "admin_add",
        "promo_field.code",
        "promo_field.percent",
        "promo_field.uses",
        "promo_field.expiry",
        "screen_text",
        "button_text",
        "button_url",
        "look_text",
        "setting",
        "cloud_login",
        "cloud_password",
        "tariff_new",
        "tariff_name",
        "tariff_text",
        "tariff_url",
        "tariff_stars",
        "tariff_cents",
        "video_del",
        "video_source",
        "video_starter.count",
        "video_starter.order",
        "video_setting.video_price_cents",
    }
    for kind in ("user_find", "user_videos", "user_tries", "admin_add"):
        spec = spec_for({"kind": kind, "user_id": 5})
        assert spec is not None and spec.name == PREFIX + kind
    spec = spec_for({"kind": "promo_field", "field": "expiry", "item_id": 3})
    assert spec is not None and spec.name == PREFIX + "promo_field.expiry" and spec.arg == 3
    tariff = spec_for({"kind": "tariff_stars", "tariff_id": 7})
    assert tariff is not None and tariff.arg == 7
    priced = spec_for({"kind": "video_setting", "key": "video_min", "default": "2"})
    assert priced is not None and priced.name == PREFIX + "video_setting.video_min"
    assert spec_for({"kind": "no_such_kind"}) is None


@pytest.mark.parametrize("name", sorted(FORMS))
async def test_a_modal_answers_an_admin_with_a_screen_or_a_notice(uow: Uow, name: str) -> None:
    owner = await person(uow, OWNER)
    reply = await submit(uow, owner, config(), ModalSpec("t", PREFIX + name, _one(), 0), "x")
    assert isinstance(reply, Rendered | Notice)


def _one():
    from shop_bot.discord_ui.reply import ModalInput

    return (ModalInput("value", "v"),)


def test_a_form_of_several_fields_and_a_kind_split_by_a_value() -> None:
    prize = spec_for({"kind": "prize_new_videos", "game_id": 4})
    assert prize is not None and [i.key for i in prize.inputs] == ["value", "weight"]
    assert prize.arg == 4 and prize.name == PREFIX + "prize_new_videos"
    notice = spec_for({"kind": "notice_field", "field": "delay", "item_id": 2, "default": "30м"})
    assert notice is not None and notice.name == PREFIX + "notice_field.delay"
    assert notice.inputs[0].default == "30м" and notice.arg == 2
    repeat = spec_for({"kind": "repeat_msg", "mode": "variant.de", "message_id": 9})
    assert repeat is not None and repeat.arg == 9 and repeat.inputs[0].paragraph
    assert spec_for({"kind": "repeat_msg", "mode": "variant.xx", "message_id": 9}) is None
