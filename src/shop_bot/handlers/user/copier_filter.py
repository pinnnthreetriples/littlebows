from __future__ import annotations

import html
from typing import Any

from aiogram import F, Router
from aiogram.fsm.context import FSMContext
from aiogram.fsm.state import State, StatesGroup
from aiogram.types import CallbackQuery, Message

from shop_bot.handlers.ui import event_bot, reply_hint, show
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import SysCb
from shop_bot.services.copier import (
    SAFETY_PRESETS,
    DeletionFilter,
    parse_deletion_rules,
)
from shop_bot.services.copier.billing import Bill, quote
from shop_bot.services.html_text import from_html
from shop_bot.services.pricing import usd
from shop_bot.services.render import Rendered, Rows


class CopierWizard(StatesGroup):
    waiting_source = State()
    waiting_target = State()
    waiting_clear_filter = State()
    confirm = State()


FILTER_PROMPT_TEXT = (
    "🎯 <b>Настройка выборочного удаления</b>\n\n"
    "Укажите даты, месяцы или номера постов для удаления:\n"
    "• <b>Месяцы:</b> <code>сентябрь 2024, декабрь</code>\n"
    "• <b>Диапазоны дат:</b> <code>01.09.2024 - 15.09.2024</code>\n"
    "• <b>Конкретные даты:</b> <code>15.10.2024</code>\n"
    "• <b>Номера постов:</b> <code>посты 12, 15, 20-25</code>\n\n"
    "<i>Можно комбинировать несколько правил (каждое с новой строки или через запятую).</i>"
)


def html_screen(text: str, rows: Rows) -> Rendered:
    plain, entities = from_html(text)
    return Rendered(text=plain, entities=entities, rows=rows)


def filter_prompt_screen() -> Rendered:
    return html_screen(FILTER_PROMPT_TEXT, [[cb("⬅️ Назад к параметрам", "copier_filter_cancel")]])


def filter_summary_screen(summary: str) -> Rendered:
    rows: Rows = [
        [cb("✅ Подтвердить фильтр", "copier_filter_confirm")],
        [cb("✏️ Изменить", "copier_filter_edit"), cb("❌ Отмена", "copier_filter_cancel")],
    ]
    return html_screen(f"{summary}\n\nПодтвердите выбор или измените правила:", rows)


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


def confirmation_text(
    source: str,
    target: str,
    limit: int | None,
    media: str,
    preset: str,
    clear_mode: str = "none",
    filter_data: dict[str, Any] | None = None,
    writer_kind: str | None = None,
    account: str | None = None,
    bill: Bill | None = None,
) -> str:
    limit_label = "Все посты" if not limit else f"{limit} постов"
    media_labels = {
        "all": "Все медиа и файлы",
        "photo": "Только фото и текст",
        "text": "Только текст",
    }
    pr = SAFETY_PRESETS.get(preset, SAFETY_PRESETS["safe"])

    if clear_mode == "all":
        mode_label = "🧹 Полная очистка канала"
    elif clear_mode == "selective":
        mode_label = "🎯 Выборочная очистка"
    else:
        mode_label = "➕ Дополнение (без удаления)"

    writer_line = _writer_line(writer_kind, account)
    clear_note = _clear_note(clear_mode)
    plan = ""
    if clear_mode == "selective" and filter_data:
        plan = f"{DeletionFilter.from_dict(filter_data).format_summary()}\n\n"

    return (
        "⚙️ <b>Параметры копирования:</b>\n\n"
        f"• <b>Источник:</b> <code>{source}</code>\n"
        f"• <b>Куда:</b> <code>{target}</code>\n"
        f"• <b>Режим:</b> {mode_label}\n"
        f"• <b>Количество постов:</b> {limit_label}\n"
        "• <b>Порядок:</b> Хронологический (от старых к новым)\n"
        f"• <b>Медиа:</b> {media_labels.get(media, 'Все медиа')}\n"
        f"• <b>Защита от спам-блока:</b> {pr.label}\n"
        f"{writer_line}"
        f"{price_line(bill)}\n"
        f"{plan}"
        f"{clear_note}"
        "<i>Интервалы и паузы защищают Telegram-аккаунт от бана и FloodWait.</i>"
    )


def start_label(bill: Bill | None) -> str:
    if bill is None or bill.price_cents == 0:
        return "🚀 Запустить копирование"
    return f"🚀 Запустить за {usd(bill.price_cents)}"


def confirmation_rows(
    limit: int | None, media: str, preset: str, clear_mode: str = "none", bill: Bill | None = None
) -> Rows:
    pr = SAFETY_PRESETS.get(preset, SAFETY_PRESETS["safe"])
    if clear_mode == "all":
        mode_btn = "🧹 Режим: Полная очистка"
    elif clear_mode == "selective":
        mode_btn = "🎯 Режим: Выборочная очистка"
    else:
        mode_btn = "➕ Режим: Дополнение"

    rows: Rows = [
        [
            cb(f"📑 Лимит: {'Все' if not limit else str(limit)}", "copier_toggle_limit"),
            cb(f"🖼 Медиа: {'Все' if media == 'all' else 'Текст'}", "copier_toggle_media"),
        ],
        [cb(mode_btn, "copier_toggle_clear")],
    ]
    if clear_mode == "selective":
        rows.append([cb("✏️ Изменить фильтр", "copier_filter_edit")])
    rows.extend(
        [
            [cb(f"🛡 Защита: {pr.label}", "copier_toggle_preset")],
            [cb(start_label(bill), "copier_confirm_start")],
            [cb("❌ Отмена", SysCb(name="channel_copier").pack())],
        ]
    )
    return rows


async def show_confirmation(
    event: Message | CallbackQuery,
    source: str,
    target: str,
    limit: int | None,
    media: str,
    preset: str = "safe",
    clear_mode: str = "none",
    filter_data: dict[str, Any] | None = None,
    clear_target: bool = False,
    writer_kind: str | None = None,
    account: str | None = None,
    toast: str | None = None,
    bill: Bill | None = None,
) -> None:
    if clear_mode == "none" and clear_target:
        clear_mode = "all"
    text = confirmation_text(
        source, target, limit, media, preset, clear_mode, filter_data, writer_kind, account, bill
    )
    rows = confirmation_rows(limit, media, preset, clear_mode, bill)
    await show(event, html_screen(text, rows), event_bot(event), toast=toast)


async def refresh_confirmation(
    query: CallbackQuery, state: FSMContext, data: dict[str, Any], **updates: Any
) -> None:
    if updates:
        await state.update_data(**updates)
    d = await state.get_data()
    cur_mode = d.get("clear_mode", "all" if d.get("clear_target") else "none")
    await show_confirmation(
        query,
        d.get("source", ""),
        d.get("target", ""),
        d.get("limit"),
        d.get("media", "all"),
        d.get("preset", "safe"),
        clear_mode=cur_mode,
        filter_data=d.get("filter_data"),
        writer_kind=d.get("writer_kind"),
        account=d.get("account"),
        bill=await quote(data["uow"], data["config"], query.from_user.id),
    )


async def on_filter_input(message: Message, state: FSMContext, **data: Any) -> None:
    text = (message.text or "").strip()
    try:
        filt = parse_deletion_rules(text)
    except ValueError as exc:
        await reply_hint(
            message,
            f"❌ <b>Ошибка в правилах:</b> {html.escape(str(exc))}\n\n"
            "Пожалуйста, проверьте формат и отправьте снова, либо нажмите «Назад».",
            parse_mode="HTML",
        )
        return

    await state.update_data(clear_mode="selective", clear_target=True, filter_data=filt.to_dict())
    await show(message, filter_summary_screen(filt.format_summary()), event_bot(message))


async def on_filter_confirm(query: CallbackQuery, state: FSMContext, **data: Any) -> None:
    await state.set_state(CopierWizard.confirm)
    d = await state.get_data()
    await show_confirmation(
        query,
        d.get("source", ""),
        d.get("target", ""),
        d.get("limit"),
        d.get("media", "all"),
        d.get("preset", "safe"),
        clear_mode="selective",
        filter_data=d.get("filter_data"),
        writer_kind=d.get("writer_kind"),
        account=d.get("account"),
        toast="Фильтр сохранён!",
        bill=await quote(data["uow"], data["config"], query.from_user.id),
    )


async def on_filter_edit(query: CallbackQuery, state: FSMContext, **data: Any) -> None:
    await state.set_state(CopierWizard.waiting_clear_filter)
    await show(query, filter_prompt_screen(), event_bot(query))


async def on_filter_cancel(query: CallbackQuery, state: FSMContext, **data: Any) -> None:
    await state.update_data(clear_mode="none", clear_target=False, filter_data=None)
    await state.set_state(CopierWizard.confirm)
    d = await state.get_data()
    await show_confirmation(
        query,
        d.get("source", ""),
        d.get("target", ""),
        d.get("limit"),
        d.get("media", "all"),
        d.get("preset", "safe"),
        clear_mode="none",
        filter_data=None,
        writer_kind=d.get("writer_kind"),
        account=d.get("account"),
        toast="Выборочная очистка отменена",
        bill=await quote(data["uow"], data["config"], query.from_user.id),
    )


def register_copier_filter(router: Router) -> None:
    router.message.register(on_filter_input, CopierWizard.waiting_clear_filter, F.text)
    router.callback_query.register(on_filter_confirm, F.data == "copier_filter_confirm")
    router.callback_query.register(on_filter_edit, F.data == "copier_filter_edit")
    router.callback_query.register(on_filter_cancel, F.data == "copier_filter_cancel")
