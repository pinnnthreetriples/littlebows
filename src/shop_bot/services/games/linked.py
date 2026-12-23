"""Accounts linked by the same IP and device (the hashes `user_signals` already keeps).

`announce` is part of the background tick (services/jobs.py): when several new accounts share one
pair, the admins get one message about the group, with two answers (handlers/admin/linked.py).
Nothing happens to the accounts by itself: only the main admin's press blocks them. An account is told
about once. `linked_block` is the list on the withdrawal's card (pay_out.py)."""

from collections.abc import Sequence
from datetime import timedelta

from aiogram import Bot

from shop_bot.config import Settings
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.repos.linked import DIFFERENT, FRAUD, LinkedAccount
from shop_bot.repos.uow import Uow
from shop_bot.services import admins
from shop_bot.services.lifetime import utc_now
from shop_bot.services.notify import to_admins
from shop_bot.services.render import Rows

SECTION = "linked"
WINDOW = timedelta(days=1)
GROUP_MIN = 3
OTHERS = "Решает главный админ."  # what the other admins read instead of the buttons
SHOWN = 20  # accounts listed in one message: Telegram's limit is 4096 characters


def verdict_button(group_id: int, verdict: str) -> str:
    """«Накрутка» only asks: the block is under the question's own button."""
    return AdmCb(section=SECTION, action=verdict, item_id=group_id).pack()


def verdict_rows(group_id: int) -> Rows:
    return [
        [cb("👥 Это разные люди", verdict_button(group_id, DIFFERENT))],
        [cb("⛔ Накрутка — заблокировать всех", verdict_button(group_id, FRAUD), "danger")],
    ]


def _line(account: LinkedAccount) -> str:
    name = f"@{account.username} (id {account.user_id})" if account.username else ""
    marks = (" · уже выводил" if account.payouts else "") + (" · 🚫" if account.banned else "")
    who = name or f"id {account.user_id}"
    return f"• {who} — видео: {account.videos}, выиграл ⭐ {account.stars}{marks}"


def account_lines(accounts: Sequence[LinkedAccount]) -> str:
    lines = [_line(account) for account in accounts[:SHOWN]]
    if len(accounts) > SHOWN:
        lines.append(f"…и ещё {len(accounts) - SHOWN}")
    return "\n".join(lines)


def group_text(accounts: Sequence[LinkedAccount]) -> str:
    videos, stars = sum(a.videos for a in accounts), sum(a.stars for a in accounts)
    return (
        "👥 Новые аккаунты с одного адреса и устройства\n"
        f"Аккаунтов: {len(accounts)} · видео: {videos} · выиграно ⭐ {stars}\n\n"
        f"{account_lines(accounts)}\n\n"
        "Так выглядит накрутка, но бывает и у разных людей в одной сети с одинаковыми телефонами. "
        "Бот никого не заблокировал."
    )


async def linked_block(uow: Uow, user_id: int) -> str:
    """The linked accounts for the withdrawal's card; empty when there are none."""
    ids = await uow.linked.linked_to(user_id)
    if not ids:
        return ""
    return f"\n\n👥 Связанные аккаунты:\n{account_lines(await uow.linked.accounts(ids))}"


async def announce(uow: Uow, bot: Bot, config: Settings) -> int:
    """Tells the admins about the new groups; returns how many. A group is saved before its
    message goes, so it is told once; one that reached nobody is told at the next tick."""
    pairs = await uow.linked.new_by_pair(utc_now() - WINDOW)
    skip = set(await admins.all_ids(uow, config)) if pairs else set()
    told = 0
    for pair, users in sorted(pairs.items(), key=lambda item: -len(item[1])):
        fresh = users - skip  # one farm seen through two addresses is one group
        if len(fresh) < GROUP_MIN:
            continue
        skip |= fresh
        group_id = await uow.linked.add_group(pair, sorted(fresh))
        text = group_text(await uow.linked.accounts(fresh))
        await uow.commit()
        if not await to_admins(uow, bot, config, text, verdict_rows(group_id), others=OTHERS):
            await uow.linked.drop_group(group_id)
            await uow.commit()
            break
        told += 1
    return told
