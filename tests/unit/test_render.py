from dataclasses import dataclass

from shop_bot.keyboards.builder import to_markup
from shop_bot.keyboards.callbacks import NavCb, SysCb
from shop_bot.services.i18n import using
from shop_bot.services.render import BtnSpec, build_rows


@dataclass
class FakeButton:
    row: int
    pos: int
    text: str
    action: str
    style: str | None = None
    icon_emoji_id: str | None = None
    visible: bool = True


def test_rows_follow_order_and_actions() -> None:
    buttons = [
        FakeButton(1, 1, "Отзывы", "sys:reviews"),
        FakeButton(0, 0, "Каталог", "sys:catalog", style="primary"),
        FakeButton(1, 0, "Оферта", "screen:offer"),
        FakeButton(2, 0, "Админ", "url:https://t.me/admin", style="success"),
        FakeButton(3, 0, "Скрытая", "screen:main", visible=False),
    ]
    rows = build_rows(buttons, arg=7, slots={})
    assert [[b.text for b in row] for row in rows] == [["Каталог"], ["Оферта", "Отзывы"], ["Админ"]]
    assert rows[0][0].callback == SysCb(name="catalog", arg=7).pack()
    assert rows[1][0].callback == NavCb(key="offer").pack()
    assert rows[2][0].url == "https://t.me/admin"


def test_slot_is_replaced_by_dynamic_rows() -> None:
    dynamic = [[BtnSpec("A", callback="a")], [BtnSpec("B", callback="b")]]
    buttons = [FakeButton(0, 0, "x", "slot:items"), FakeButton(1, 0, "Назад", "screen:main")]
    rows = build_rows(buttons, arg=0, slots={"items": dynamic})
    assert [[b.text for b in row] for row in rows] == [["A"], ["B"], ["Назад"]]


def test_unknown_style_is_dropped_and_icon_kept() -> None:
    button = FakeButton(0, 0, "Цвет", "screen:main", style="pink", icon_emoji_id="555")
    markup = to_markup(build_rows([button], arg=0, slots={}))
    assert markup is not None
    tg_button = markup.inline_keyboard[0][0]
    assert tg_button.style is None
    assert tg_button.icon_custom_emoji_id == "555"


def test_premium_icon_replaces_plain_leading_emoji() -> None:
    rows = [
        [BtnSpec("👤 Профиль", callback="p", icon="555")],
        [BtnSpec("🇷🇺 Госуслуги", callback="g", icon="555")],
        [BtnSpec("❤️‍🔥 Хит", callback="h", icon="555")],
        [BtnSpec("👤 Без иконки", callback="n")],
        [BtnSpec("👤", callback="e", icon="555")],
    ]
    markup = to_markup(rows)
    assert markup is not None
    assert [row[0].text for row in markup.inline_keyboard] == [
        "Профиль",
        "Госуслуги",
        "Хит",
        "👤 Без иконки",
        "👤",
    ]


def test_sbp_button_is_only_for_russian_speakers() -> None:
    buttons = [
        FakeButton(0, 0, "Звёзды", "sys:topup_stars"),
        FakeButton(1, 0, "СБП", "sys:topup_sbp"),
    ]
    with using("ru"):
        assert [b.text for row in build_rows(buttons, 0, {}) for b in row] == ["Звёзды", "СБП"]
    with using("en"):
        assert [b.text for row in build_rows(buttons, 0, {}) for b in row] == ["Звёзды"]
