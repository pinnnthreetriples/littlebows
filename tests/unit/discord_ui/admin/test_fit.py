"""Telegram admin screens made to fit a Discord message, and the numbered lists."""

from shop_bot.db.models.shop import User
from shop_bot.discord_ui.admin.fit import compact, finalize
from shop_bot.discord_ui.layout import to_discord
from shop_bot.keyboards.builder import cb, nav_row
from shop_bot.keyboards.callbacks import NoopCb
from shop_bot.repos.uow import Uow
from shop_bot.services.render import Rendered
from tests.unit.discord_ui.admin.helpers import OWNER, adm, calls, config, labels, person, press


def test_neighbouring_short_rows_are_joined_until_five_rows_remain() -> None:
    rows = [[cb(str(n), f"a:x:{n}")] for n in range(9)]
    fitted = compact(rows)
    assert len(fitted) <= 5 and sum(map(len, fitted)) == 9
    assert all(len(row) <= 5 for row in fitted)


def test_a_duplicate_id_gets_a_suffix_and_danger_is_kept_for_what_deletes() -> None:
    screen = Rendered(
        "x",
        rows=[
            [cb("Сегодня", "a:stats:list:0:1:today", "danger")],
            [cb("🔄 Обновить", "a:stats:list:0:1:today", "danger")],
            [cb("🗑 Удалить", "a:promo:del:1:1:", "danger")],
        ],
    )
    fitted = finalize(screen)
    assert calls(fitted) == [
        "a:stats:list:0:1:today",
        "a:stats:list:0:1:today#2",
        "a:promo:del:1:1:",
    ]
    assert [b.style for row in fitted.rows for b in row] == [None, None, "danger"]
    assert all(row for row in to_discord(fitted).rows)


def test_a_pager_counter_moves_onto_the_next_button() -> None:
    rows = [nav_row(2, 5, "a:users:list:0:1:", "a:users:list:0:3:")]
    assert NoopCb().pack() in [b.callback for b in rows[0]]
    fitted = finalize(Rendered("x", rows=rows))
    assert labels(fitted) == ["◀️", "2 / 5 ▶️"]


async def test_the_users_list_is_numbered_and_pages(uow: Uow) -> None:
    cfg, owner = config(), await person(uow, OWNER)
    for n in range(1, 13):
        uow.add(User(id=1000 + n, first_name=f"U{n}", username=f"u{n}"))
    await uow.flush()
    first = await press(uow, owner, cfg, adm("users"))
    assert isinstance(first, Rendered)
    assert "👥 Пользователи: 13" in first.text and "10. " in first.text and "11. " not in first.text
    assert labels(first)[1:11] == [str(n) for n in range(1, 11)]
    assert adm("users", "list", 0, 2) in calls(first)
    second = await press(uow, owner, cfg, adm("users", "list", 0, 2))
    assert "11. " in second.text and "13. " in second.text  # type: ignore[union-attr]
    assert labels(second)[1:4] == ["11", "12", "13"]
    card = await press(uow, owner, cfg, calls(second)[1])
    assert isinstance(card, Rendered) and card.text.startswith("👤")


def test_rows_that_cannot_be_joined_are_laid_out_five_to_a_row_in_order() -> None:
    rows = [[cb(str(n), f"a:x:{3 * n + m}") for m in range(3)] for n in range(7)]
    fitted = compact(rows)
    assert len(fitted) <= 5 and all(len(row) <= 5 for row in fitted)
    assert [b.callback for row in fitted for b in row] == [f"a:x:{n}" for n in range(21)]
