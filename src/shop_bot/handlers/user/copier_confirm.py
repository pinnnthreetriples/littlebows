"""The copier's confirmation: the chosen parameters, the option toggles and the start button.

The body and the buttons are the editable `copier_confirm` screen; the parameters come after
the body, and the toggles (their labels show the current values) fill its `copier_options` slot.
Two start buttons exist: the free one, and the paid one whose label gets the price appended."""

from __future__ import annotations

from dataclasses import replace
from typing import Any

from aiogram.fsm.context import FSMContext
from aiogram.types import CallbackQuery, Message

from shop_bot.handlers.ui import event_bot, show
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import SysCb
from shop_bot.repos.uow import Uow
from shop_bot.services.copier import SAFETY_PRESETS, DeletionFilter
from shop_bot.services.copier.billing import Bill, quote
from shop_bot.services.html_text import from_html
from shop_bot.services.pricing import usd
from shop_bot.services.render import Rendered, Rows
from shop_bot.services.screens import compose

KEY = "copier_confirm"
START_FREE, START_PAID = "copier_confirm_start", "copier_confirm_paid"
MEDIA_LABELS = {
    "all": "Все медиа и файлы",
    "photo": "Только фото и текст",
    "text": "Только текст",
}
MODE_LABELS = {
    "all": "🧹 Полная очистка канала",
    "selective": "🎯 Выборочная очистка",
    "none": "➕ Дополнение (без удаления)",
}
MODE_BUTTONS = {
    "all": "🧹 Режим: Полная очистка",
    "selective": "🎯 Режим: Выборочная очистка",
    "none": "➕ Режим: Дополнение",
}


def _writer_line(writer_kind: str | None, account: str | None) -> str:
    who = f"@{account}" if account else "аккаунт-копировщик"
    if writer_kind == "user":
        return f"• <b>Публикует:</b> аккаунт {who} (премиум-эмодзи сохраняются)\n"
    if writer_kind == "bot":
        return (
            "• <b>Публикует:</b> бот\n"
            "⚠️ <i>Премиум-эмодзи в постах могут потеряться. Чтобы сохранить их, добавьте "
            f"администратором ещё и {who} (права на публикацию и удаление сообщений).</i>\n"
        )
    return ""


def _clear_note(clear_mode: str) -> str:
    if clear_mode not in ("all", "selective"):
        return ""
    return (
        "🛡 <i>Старые посты удаляются только после того, как копирование успешно завершится: "
        "если оно прервётся, ваши прежние посты останутся на месте.</i>\n\n"
    )


def price_line(bill: Bill | None) -> str:
    if bill is None or bill.price_cents == 0:
        return ""
    return (
        f"• <b>Стоимость:</b> {usd(bill.price_cents)} (спишется с баланса при запуске)\n"
        f"• <b>Ваш баланс:</b> {usd(bill.balance_cents)}"
        f"{' ⚠️ не хватает' if bill.short else ''}\n"
        "<i>Если копирование не удастся запустить или вы отмените его до старта, "
        "деньги вернутся.</i>\n"
    )


def confirmation_tail(d: dict[str, Any], clear_mode: str, bill: Bill | None) -> str:
    """The parameters under the screen's body, as HTML."""
    limit = d.get("limit")
    pr = SAFETY_PRESETS.get(d.get("preset", "safe"), SAFETY_PRESETS["safe"])
    filter_data = d.get("filter_data")
    plan = ""
    if clear_mode == "selective" and filter_data:
        plan = f"{DeletionFilter.from_dict(filter_data).format_summary()}\n\n"
    return (
        f"• <b>Источник:</b> <code>{d.get('source', '')}</code>\n"
        f"• <b>Куда:</b> <code>{d.get('target', '')}</code>\n"
        f"• <b>Режим:</b> {MODE_LABELS.get(clear_mode, MODE_LABELS['none'])}\n"
        f"• <b>Количество постов:</b> {'Все посты' if not limit else f'{limit} постов'}\n"
        "• <b>Порядок:</b> Хронологический (от старых к новым)\n"
        f"• <b>Медиа:</b> {MEDIA_LABELS.get(d.get('media', 'all'), 'Все медиа')}\n"
        f"• <b>Защита от спам-блока:</b> {pr.label}\n"
        f"{_writer_line(d.get('writer_kind'), d.get('account'))}"
        f"{price_line(bill)}\n"
        f"{plan}"
        f"{_clear_note(clear_mode)}"
        "<i>Интервалы и паузы защищают Telegram-аккаунт от бана и FloodWait.</i>"
    )


def option_rows(d: dict[str, Any], clear_mode: str) -> Rows:
    """The toggles: what fills the `copier_options` slot."""
    limit, media = d.get("limit"), d.get("media", "all")
    pr = SAFETY_PRESETS.get(d.get("preset", "safe"), SAFETY_PRESETS["safe"])
    rows: Rows = [
        [
            cb(f"📑 Лимит: {'Все' if not limit else str(limit)}", "copier_toggle_limit"),
            cb(f"🖼 Медиа: {'Все' if media == 'all' else 'Текст'}", "copier_toggle_media"),
        ],
        [cb(MODE_BUTTONS.get(clear_mode, MODE_BUTTONS["none"]), "copier_toggle_clear")],
    ]
    if clear_mode == "selective":
        rows.append([cb("✏️ Изменить фильтр", "copier_filter_edit")])
    rows.append([cb(f"🛡 Защита: {pr.label}", "copier_toggle_preset")])
    return rows


def _priced(rows: Rows, bill: Bill | None) -> Rows:
    """The paid start button shows the price after its label: «🚀 Запустить за» + « $4»."""
    if bill is None or bill.price_cents == 0:
        return rows
    paid, price = SysCb(name=START_PAID).pack(), usd(bill.price_cents)
    return [
        [replace(s, text=f"{s.text} {price}") if s.callback == paid else s for s in row]
        for row in rows
    ]


async def confirmation_screen(
    uow: Uow, d: dict[str, Any], bill: Bill | None, admin: bool = False
) -> Rendered:
    clear_mode = d.get("clear_mode", "all" if d.get("clear_target") else "none")
    free = bill is None or bill.price_cents == 0
    tail, entities = from_html(confirmation_tail(d, clear_mode, bill))
    screen = await compose(
        uow,
        KEY,
        tail=tail,
        tail_entities=entities,
        slots={"copier_options": option_rows(d, clear_mode)},
        hide=frozenset({f"sys:{START_PAID if free else START_FREE}"}),
        admin=admin,
    )
    screen.rows = _priced(screen.rows, bill)
    return screen


async def refresh_confirmation(
    event: Message | CallbackQuery,
    state: FSMContext,
    data: dict[str, Any],
    toast: str | None = None,
    **updates: Any,
) -> None:
    """Saves `updates` to the wizard and shows the confirmation for what it now holds."""
    if updates:
        await state.update_data(**updates)
    d = await state.get_data()
    user_id = event.from_user.id if event.from_user else 0
    bill = await quote(data["uow"], data["config"], user_id)
    screen = await confirmation_screen(data["uow"], d, bill, data["edit_mode"])
    await show(event, screen, event_bot(event), toast=toast)
