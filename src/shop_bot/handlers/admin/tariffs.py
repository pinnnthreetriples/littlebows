"""«💎 Полный доступ»: the tariffs the owner sells. The list, a tariff's card (name, description,
link, both prices, order, pause, purchases, delete). Typed values are in tariff_inputs.py."""

from collections.abc import Awaitable, Callable
from datetime import UTC

from shop_bot.db.models.tariffs import FullAccessTariff, TariffPurchase
from shop_bot.handlers.admin.common import panel, section
from shop_bot.handlers.admin.game_ask import ask
from shop_bot.handlers.admin.tariff_ask import (
    NAME_MAX,
    STARS_MAX,
    ask_description,
    lang_note,
    tariff_cb,
    with_note,
)
from shop_bot.handlers.context import Ctx
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.services import admin_journal, admins
from shop_bot.services.errors import Notice
from shop_bot.services.notify import who
from shop_bot.services.pricing import usd
from shop_bot.services.render import Rendered, Rows
from shop_bot.services.tariff_texts import description_of, name_of
from shop_bot.services.tariffs import for_sale

PURCHASES_SHOWN = 20
PREVIEW = 300


def status_of(tariff: FullAccessTariff) -> str:
    missing = [
        why
        for why, absent in (
            ("нет ссылки", not tariff.url),
            ("нет цены в звёздах", tariff.price_stars <= 0),
            ("нет цены в долларах", tariff.price_cents <= 0),
        )
        if absent
    ]
    if missing:
        return f"⛔ скрыт от покупателей: {', '.join(missing)}"
    if not tariff.enabled:
        return "⏸ на паузе, покупатели его не видят"
    return "✅ в продаже"


def _mark(tariff: FullAccessTariff) -> str:
    return "✅" if for_sale(tariff) else "⛔"


async def list_panel(ctx: Ctx) -> Rendered:
    rows: Rows = []
    for tariff in await ctx.uow.tariffs.all():
        stars = f"⭐ {tariff.price_stars}" if tariff.price_stars else "⭐ —"
        price = usd(tariff.price_cents) if tariff.price_cents else "$ —"
        label = f"{_mark(tariff)} {name_of(tariff)} · {stars} · {price}"
        rows.append([cb(label, tariff_cb("item", tariff.id))])
    rows.append([cb("➕ Добавить тариф", tariff_cb("add"), "success")])
    text = (
        "💎 Полный доступ — тарифы: за каждый покупатель получает свою ссылку на архив "
        "(например, на папку в Mega) и находит её потом в «📂 Мой архив».\n\n"
        "✅ — тариф в продаже. ⛔ — покупатели его не видят: нужны ссылка и обе цены "
        "(в звёздах и в долларах). Откройте тариф, чтобы всё это задать."
    )
    return panel(text, rows)


def _preview(tariff: FullAccessTariff) -> str:
    text = description_of(tariff)[0].strip()
    return (text[:PREVIEW] + "…") if len(text) > PREVIEW else text or "(пусто)"


async def card_panel(ctx: Ctx, tariff: FullAccessTariff) -> Rendered:
    tariffs = await ctx.uow.tariffs.all()
    own = await admins.own(ctx.uow, ctx.config)
    bought = (await ctx.uow.tariffs.purchase_counts(own)).get(tariff.id, 0)
    stars = tariff.price_stars or "не задана"
    price = usd(tariff.price_cents) if tariff.price_cents else "не задана"
    lines = [
        f"💎 {name_of(tariff)}",
        f"Состояние: {status_of(tariff)}",
        f"🔗 Ссылка: {tariff.url or 'не задана'}",
        f"⭐ Цена: {stars}",
        f"💲 Цена: {price}",
        f"🔢 Место в списке: {tariffs.index(tariff) + 1} из {len(tariffs)}",
        f"📊 Куплено: {bought}",
        *lang_note(),
        "",
        "Описание:",
        _preview(tariff),
    ]
    pause = "▶️ Включить продажу" if not tariff.enabled else "⏸ Приостановить продажу"
    prices = [
        cb("✏️ Цена ⭐", tariff_cb("stars", tariff.id)),
        cb("✏️ Цена $", tariff_cb("cents", tariff.id)),
    ]
    rows: Rows = [
        [
            cb("✏️ Название", tariff_cb("name", tariff.id)),
            cb("✏️ Описание", tariff_cb("text", tariff.id)),
        ],
        [cb("✏️ Ссылка", tariff_cb("url", tariff.id))],
        *([prices] if admins.is_main(ctx.config, ctx.user_id) else []),
        [
            cb("⬆️ Выше", tariff_cb("up", tariff.id)),
            cb("⬇️ Ниже", tariff_cb("down", tariff.id)),
        ],
        [cb(pause, tariff_cb("toggle", tariff.id))],
        [cb(f"📊 Покупки ({bought})", tariff_cb("buys", tariff.id))],
        [cb("🗑 Удалить", tariff_cb("delask", tariff.id), "danger")],
        [cb("⬅️ К тарифам", tariff_cb("list"))],
    ]
    return panel("\n".join(lines), rows)


async def get_tariff(ctx: Ctx, tariff_id: int) -> FullAccessTariff:
    tariff = await ctx.uow.tariffs.get(tariff_id)
    if tariff is None:
        raise Notice("Тариф не найден: возможно, его уже удалили.")
    return tariff


async def _card(ctx: Ctx, tariff: FullAccessTariff, _data: AdmCb) -> Rendered:
    return await card_panel(ctx, tariff)


async def _toggle(ctx: Ctx, tariff: FullAccessTariff, _data: AdmCb) -> Rendered:
    tariff.enabled = not tariff.enabled
    states = ("выключена", "включена") if tariff.enabled else ("включена", "выключена")
    target = f"«{name_of(tariff)}»: продажа"
    admin_journal.note(ctx.uow, ctx.user_id, "tariff_edit", target, *states)
    screen = await card_panel(ctx, tariff)
    screen.toast = "Продажа включена" if tariff.enabled else "Продажа приостановлена"
    return screen


async def _move(ctx: Ctx, tariff: FullAccessTariff, data: AdmCb) -> Rendered:
    await ctx.uow.tariffs.move(tariff, -1 if data.action == "up" else 1)
    return await card_panel(ctx, tariff)


async def _name(ctx: Ctx, tariff: FullAccessTariff, _data: AdmCb) -> Rendered:
    text = with_note(f"Название тарифа (до {NAME_MAX} символов). Сейчас: {name_of(tariff)}")
    return await ask(ctx, "tariff_name", text, tariff_cb("item", tariff.id), tariff_id=tariff.id)


async def _url(ctx: Ctx, tariff: FullAccessTariff, _data: AdmCb) -> Rendered:
    text = (
        "Ссылка на архив этого тарифа, например на папку в Mega: её получит покупатель после "
        f"оплаты. Сейчас: {tariff.url or 'не задана'}\n\nПришлите «-», чтобы убрать ссылку "
        "(тариф скроется от покупателей)."
    )
    return await ask(ctx, "tariff_url", text, tariff_cb("item", tariff.id), tariff_id=tariff.id)


async def _stars(ctx: Ctx, tariff: FullAccessTariff, _data: AdmCb) -> Rendered:
    text = (
        f"Цена в звёздах Telegram: целое число от 1 до {STARS_MAX}, например 500. "
        f"Сейчас: {tariff.price_stars or 'не задана'}."
    )
    return await ask(ctx, "tariff_stars", text, tariff_cb("item", tariff.id), tariff_id=tariff.id)


async def _cents(ctx: Ctx, tariff: FullAccessTariff, _data: AdmCb) -> Rendered:
    now = usd(tariff.price_cents) if tariff.price_cents else "не задана"
    text = (
        f"Цена в долларах (для оплаты через CryptoBot), например 5, 12.5 или 9,99. Сейчас: {now}."
    )
    return await ask(ctx, "tariff_cents", text, tariff_cb("item", tariff.id), tariff_id=tariff.id)


async def _delete_ask(ctx: Ctx, tariff: FullAccessTariff, _data: AdmCb) -> Rendered:
    text = (
        f"🗑 Удалить тариф «{name_of(tariff)}»?\n\nТе, кто его уже купил, сохранят ссылку в "
        "своём архиве. Новые покупки станут невозможны."
    )
    rows: Rows = [
        [cb("🗑 Да, удалить", tariff_cb("del", tariff.id), "danger")],
        [cb("Отмена", tariff_cb("item", tariff.id))],
    ]
    return panel(text, rows)


async def _delete(ctx: Ctx, tariff: FullAccessTariff, _data: AdmCb) -> Rendered:
    admin_journal.note(ctx.uow, ctx.user_id, "tariff_delete", f"«{name_of(tariff)}»")
    await ctx.uow.tariffs.delete(tariff)
    screen = await list_panel(ctx)
    screen.toast = "Тариф удалён"
    return screen


def _paid(purchase: TariffPurchase) -> str:
    if purchase.method == "stars":
        return f"⭐ {purchase.stars}"
    if purchase.method == "promo":
        return f"бесплатно ({purchase.promo_code})"
    if purchase.method == "gift":
        return "🎁 подарок за игру"
    return usd(purchase.cents)


async def purchases_panel(ctx: Ctx, tariff: FullAccessTariff) -> Rendered:
    own = await admins.own(ctx.uow, ctx.config)
    total = (await ctx.uow.tariffs.purchase_counts(own)).get(tariff.id, 0)
    lines = [f"📊 Покупки тарифа «{name_of(tariff)}»: всего {total}"]
    for purchase in await ctx.uow.tariffs.purchases_for(tariff.id, PURCHASES_SHOWN, own):
        at = purchase.created_at.replace(tzinfo=UTC).astimezone(ctx.config.tz)
        lines.append(
            f"{at:%d.%m.%Y %H:%M} · {await who(ctx.uow, purchase.user_id)} · {_paid(purchase)}"
        )
    if total > PURCHASES_SHOWN:
        lines.append(f"…показаны последние {PURCHASES_SHOWN}")
    return panel("\n".join(lines), [[cb("⬅️ К тарифу", tariff_cb("item", tariff.id))]])


async def _purchases(ctx: Ctx, tariff: FullAccessTariff, _data: AdmCb) -> Rendered:
    return await purchases_panel(ctx, tariff)


Action = Callable[[Ctx, FullAccessTariff, AdmCb], Awaitable[Rendered]]
ACTIONS: dict[str, Action] = {
    "toggle": _toggle,
    "up": _move,
    "down": _move,
    "name": _name,
    "url": _url,
    "stars": _stars,
    "cents": _cents,
    "delask": _delete_ask,
    "del": _delete,
    "buys": _purchases,
}


@section("tariffs")
async def tariffs_section(ctx: Ctx, data: AdmCb) -> Rendered:
    if data.action == "list":
        return await list_panel(ctx)
    if data.action == "add":
        text = f"Новый тариф. Как он называется? До {NAME_MAX} символов."
        return await ask(ctx, "tariff_new", text, tariff_cb("list"))
    tariff = await get_tariff(ctx, data.item_id)
    if data.action == "text":
        return await ask_description(ctx, tariff)
    return await ACTIONS.get(data.action, _card)(ctx, tariff, data)
