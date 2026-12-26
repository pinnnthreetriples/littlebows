"""The two gifts for the stars a player spent in the games (the home's cards of the Mini App).

«super»: videos of the archive, sent to the chat. «full»: the link of a tariff of «💎 Полный
доступ», kept in the player's archive as a bought one is. Both count the same number, the stars all
the paid plays cost (repos/gifts.py `spent`), bought and won stars alike; free and won tries,
top-ups and withdrawals do not move it. Nothing is taken for a gift, and each is given once.

The owner sets the goals and the tariff (room_editor.py). A gift with goal 0, or «full» with no
tariff that has a link, is not shown at all.

The field `gifts` of GET /api/state, and the body of POST /api/gift's answer:

    spent: the stars spent so far
    items[]: kind («super» / «full»), goal (stars), count (the videos of «super», else 0),
             state («save», «ready» or «taken»), url (the archive's link once taken, else null)"""

from collections.abc import Mapping

from shop_bot.db.models.gifts import GameGift
from shop_bot.db.models.shop import User
from shop_bot.db.models.tariffs import FullAccessTariff, TariffPurchase
from shop_bot.repos.settings import int_of
from shop_bot.repos.uow import Uow
from shop_bot.services.errors import Notice
from shop_bot.services.games.award import give_videos
from shop_bot.services.games.shapes.account import GiftKind, ServerGift, ServerGifts
from shop_bot.services.i18n import mark, t
from shop_bot.services.lifetime import utc_now
from shop_bot.services.video_starter import capacity

SUPER, FULL = "super", "full"
KINDS = (SUPER, FULL)
METHOD = "gift"  # of the «full» gift's purchase
SUPER_GOAL, SUPER_VIDEOS = "gift_super_stars", "gift_super_videos"
FULL_GOAL, FULL_TARIFF = "gift_full_stars", "gift_full_tariff"
SETTINGS = (SUPER_GOAL, SUPER_VIDEOS, FULL_GOAL, FULL_TARIFF)

NOT_YET = mark(
    "До подарка осталось потратить звёзд: {count}. Считаются только попытки, купленные за деньги."
)
GONE = mark("Этот подарок сейчас недоступен.")
SHORT = mark("Подарок ещё собирается. Он никуда не денется, загляни позже.")


class NotYet(Notice):
    """The player has not spent enough yet (the page gets error "not_yet")."""


async def _tariff(uow: Uow, cfg: Mapping[str, str]) -> FullAccessTariff | None:
    """The tariff whose link «full» gives; None when none is chosen or it has no link."""
    tariff_id = int_of(FULL_TARIFF, cfg[FULL_TARIFF])
    tariff = await uow.tariffs.get(tariff_id) if tariff_id > 0 else None
    return tariff if tariff is not None and tariff.url else None


def _item(kind: GiftKind, goal: int, count: int, spent: int, taken: bool) -> ServerGift:
    state = "taken" if taken else "ready" if spent >= goal else "save"
    return {"kind": kind, "goal": goal, "count": count, "state": state, "url": None}


async def gifts_json(uow: Uow, user_id: int, cfg: Mapping[str, str]) -> ServerGifts:
    """`cfg`: the settings SETTINGS names."""
    spent, taken = await uow.gifts.spent(user_id), await uow.gifts.taken(user_id)
    items = []
    goal, videos = int_of(SUPER_GOAL, cfg[SUPER_GOAL]), int_of(SUPER_VIDEOS, cfg[SUPER_VIDEOS])
    if goal > 0 and videos > 0:
        items.append(_item(SUPER, goal, videos, spent, SUPER in taken))
    goal, tariff = int_of(FULL_GOAL, cfg[FULL_GOAL]), await _tariff(uow, cfg)
    if goal > 0 and tariff is not None:
        # an archive bought in the bot is the player's already; a gift taken stays taken when the
        # owner chooses another tariff
        own = await uow.tariffs.bought(user_id, tariff.id)
        if own is None and FULL in taken:
            own = next(
                (p for p in await uow.tariffs.purchases_of(user_id) if p.method == METHOD), None
            )
        item = _item(FULL, goal, 0, spent, own is not None or FULL in taken)
        items.append(item | {"url": own.url if own else None})
    return {"spent": spent, "items": items}


async def _give_super(uow: Uow, user: User, videos: int) -> int | None:
    if await capacity(uow, user.id) < videos:
        raise Notice(t(SHORT))
    order, _ = await give_videos(uow, user, videos)
    if order is None:
        return None
    await uow.deliveries.release(order.id, utc_now())  # no animation to wait for
    return order.id


async def _give_full(uow: Uow, user_id: int, cfg: Mapping[str, str]) -> None:
    tariff = await _tariff(uow, cfg)
    if tariff is None or not tariff.url:
        raise Notice(t(GONE))
    await uow.tariffs.add_purchase(
        TariffPurchase(
            user_id=user_id,
            tariff_id=tariff.id,
            tariff_name=tariff.name,
            url=tariff.url,
            method=METHOD,
            cents=0,
            stars=0,
        )
    )


async def take(uow: Uow, user_id: int, kind: str) -> tuple[ServerGifts, int | None]:
    """Gives the gift: (the new `gifts`, the order whose videos are to be sent now). A repeat
    answers the same and gives nothing more. Commits."""
    try:
        await uow.video_starter.lock(user_id)
        cfg = await uow.settings.many(SETTINGS)
        body = await gifts_json(uow, user_id, cfg)
        item = next((i for i in body["items"] if i["kind"] == kind), None)
        user = await uow.users.get(user_id)
        if item is None or user is None:
            raise Notice(t(GONE))
        if item["state"] == "taken":
            await uow.rollback()
            return body, None
        if item["state"] != "ready":
            raise NotYet(t(NOT_YET, count=item["goal"] - body["spent"]))
        order_id = None
        if kind == SUPER:
            order_id = await _give_super(uow, user, item["count"])
        else:
            await _give_full(uow, user_id, cfg)
        await uow.gifts.add(
            GameGift(user_id=user_id, kind=kind, spent=body["spent"], order_id=order_id)
        )
        body = await gifts_json(uow, user_id, cfg)
        await uow.commit()
        return body, order_id
    except BaseException:  # a refusal or a cancelled request never leaves the writer lock open
        await uow.rollback()
        raise
