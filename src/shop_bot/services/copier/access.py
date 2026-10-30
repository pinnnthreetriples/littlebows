from __future__ import annotations

import logging
from dataclasses import dataclass
from typing import Any

from aiogram import Bot
from aiogram.exceptions import TelegramAPIError
from telethon import functions

from shop_bot.config import Settings
from shop_bot.services.copier.clients import POOL, CopierUnavailableError, TelethonPool
from shop_bot.services.copier.peer import invite_hash, parse_peer

logger = logging.getLogger(__name__)

OWNER_STATUSES = ("creator", "administrator")


class AccessError(Exception):
    """A refusal with a text that is safe to show to the user as is."""


@dataclass
class Writer:
    kind: str  # "user" (premium account) or "bot"
    client: Any
    target: Any  # what the engine should resolve: the verified entity or chat id
    label: str  # "@account" or "бот", for reports


def _channel_id(raw: int) -> int:
    return raw if raw < 0 else int(f"-100{raw}")


async def resolve_chat_id(bot: Bot, config: Settings, pool: TelethonPool, target: str) -> int:
    try:
        peer = parse_peer(target)
    except ValueError as exc:
        raise AccessError(f"Неверный адрес канала: {exc}") from exc
    if isinstance(peer, int):
        return _channel_id(peer)
    if peer.startswith("http"):
        try:
            reader = await pool.reader(config)
            entity: Any = await reader.get_entity(peer)  # one link gives one entity
        except CopierUnavailableError as exc:
            raise AccessError(str(exc)) from exc
        except Exception as exc:
            raise AccessError(
                "Не удалось открыть канал по инвайт-ссылке. Аккаунт-копировщик должен быть "
                "участником этого канала, а бот — его администратором."
            ) from exc
        return int(f"-100{entity.id}")
    try:
        chat = await bot.get_chat(peer if peer.startswith("@") else f"@{peer}")
    except TelegramAPIError as exc:
        raise AccessError(await _bot_missing(bot)) from exc
    return int(chat.id)


async def _bot_missing(bot: Bot) -> str:
    me = await bot.me()
    return (
        "Бот не видит этот канал. Добавьте бота "
        f"@{me.username} в канал администратором и повторите попытку."
    )


async def verify_owner(bot: Bot, user_id: int, chat_id: int) -> None:
    """Only a creator or administrator of the target may copy into it (checked by the bot)."""
    try:
        member = await bot.get_chat_member(chat_id, user_id)
    except TelegramAPIError as exc:
        raise AccessError(await _bot_missing(bot)) from exc
    if member.status not in OWNER_STATUSES:
        raise AccessError("Копировать можно только в канал, где вы владелец или администратор.")


async def _entity_for(client: Any, chat_id: int, hint: Any) -> Any:
    """The entity of exactly this channel, or None when the client cannot see it."""
    for attempt in range(2):
        for ref in (chat_id, hint):
            if ref is None:
                continue
            try:
                entity = await client.get_entity(ref)
            except Exception:  # noqa: S112
                continue
            if int(f"-100{entity.id}") == chat_id:
                return entity
        if attempt == 0:
            try:
                await client.get_dialogs(limit=100)
            except Exception:
                return None
    return None


async def _user_can_write(reader: Any, chat_id: int, hint: Any, need_delete: bool) -> Any:
    entity = await _entity_for(reader, chat_id, hint)
    if entity is None:
        return None
    try:
        perms = await reader.get_permissions(entity, "me")
    except Exception:
        return None
    if not perms or not perms.is_admin or not perms.post_messages:
        return None
    if need_delete and not perms.delete_messages:
        return None
    return entity


async def _bot_can_write(bot: Bot, chat_id: int, need_delete: bool) -> bool:
    me = await bot.me()
    try:
        member = await bot.get_chat_member(chat_id, me.id)
    except TelegramAPIError:
        return False
    if member.status == "creator":
        return True
    if member.status != "administrator" or not getattr(member, "can_post_messages", False):
        return False
    return not need_delete or bool(getattr(member, "can_delete_messages", False))


async def choose_writer(
    bot: Bot, config: Settings, pool: TelethonPool, chat_id: int, hint: Any, need_delete: bool
) -> Writer:
    """Premium account first (keeps premium emoji), the bot second, otherwise a refusal.

    Only called for a chat whose owner was already verified, so the personal account
    never posts into a channel the requesting user does not administer.
    """
    try:
        reader = await pool.reader(config)
    except CopierUnavailableError as exc:
        raise AccessError(str(exc)) from exc
    account = await pool.account_username(config)
    who = f"@{account}" if account else "аккаунт-копировщик"
    entity = await _user_can_write(reader, chat_id, hint, need_delete)
    if entity is not None:
        return Writer("user", reader, entity, who)
    if await _bot_can_write(bot, chat_id, need_delete):
        try:
            client = await pool.bot_writer(config)
        except CopierUnavailableError as exc:
            raise AccessError(str(exc)) from exc
        target = await _entity_for(client, chat_id, hint)
        return Writer("bot", client, target if target is not None else chat_id, "бот")
    me = await bot.me()
    rights = "«Публикация сообщений»" + (" и «Удаление сообщений»" if need_delete else "")
    raise AccessError(
        f"Ни у бота, ни у аккаунта нет нужных прав в канале. Добавьте администраторами с правами {rights} "
        f"бота @{me.username} и (для сохранения премиум-эмодзи) {who}."
    )


async def check_source(config: Settings, source: str, pool: TelethonPool = POOL) -> None:
    """The account can open the source now, so a typo fails at step 1 rather than after the queue."""
    try:
        peer = parse_peer(source)
    except ValueError as exc:
        raise AccessError(f"Неверный адрес канала: {exc}") from exc
    try:
        reader = await pool.reader(config)
    except CopierUnavailableError as exc:
        raise AccessError(str(exc)) from exc
    if (link := invite_hash(peer)) is not None:
        try:
            await reader(functions.messages.CheckChatInviteRequest(link))
        except Exception as exc:
            raise AccessError("Инвайт-ссылка недействительна или истекла.") from exc
        return
    if isinstance(peer, int):
        entity = await _entity_for(reader, _channel_id(peer), None)
    else:
        try:
            entity = await reader.get_entity(peer)
        except Exception:
            entity = None
    if entity is None:
        raise AccessError(
            "Канал-источник не найден. Проверьте адрес; для закрытого канала пришлите инвайт-ссылку."
        )
    if getattr(entity, "title", None) is None:
        raise AccessError("Это не канал, а пользователь или бот. Пришлите адрес канала.")


async def preflight(
    bot: Bot,
    config: Settings,
    user_id: int,
    target: str,
    need_delete: bool,
    pool: TelethonPool = POOL,
) -> Writer:
    """Everything that must hold before copying: owner check, then who publishes."""
    if not config.copier_configured:
        raise AccessError(
            "Копирование каналов недоступно: сервер не настроен. Обратитесь к администратору."
        )
    chat_id = await resolve_chat_id(bot, config, pool, target)
    await verify_owner(bot, user_id, chat_id)
    try:
        hint = parse_peer(target)
    except ValueError:
        hint = None
    return await choose_writer(
        bot, config, pool, chat_id, hint if isinstance(hint, str) else None, need_delete
    )
