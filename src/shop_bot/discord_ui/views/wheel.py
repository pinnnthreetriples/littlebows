"""«🎡 Колесо фортуны» played inside Discord: one press is one play of services/games/play.py
(the same free try, bought tries, hidden limits and prize delivery as in the web app), shown as
an embed that is edited while the pointer slows down."""

import secrets

from shop_bot.config import Settings
from shop_bot.db.models.games import Game, GameTier
from shop_bot.discord_ui import wheel_frames
from shop_bot.discord_ui.ctx import Ctx
from shop_bot.discord_ui.reply import Notice, Reply, Spin
from shop_bot.discord_ui.views.registry import dview
from shop_bot.repos.uow import Uow
from shop_bot.services.errors import Notice as Refusal
from shop_bot.services.games.buttons import WHEEL_BUTTON
from shop_bot.services.games.daily import local_now
from shop_bot.services.games.play import NO_TRIES, NoTries, play
from shop_bot.services.games.pool import Pool, load_pool
from shop_bot.services.games.prize import label_of
from shop_bot.services.games.view import play_json
from shop_bot.services.i18n import mark, t
from shop_bot.services.render import Rendered
from shop_bot.services.screens import compose
from shop_bot.services.throttle import cooldown

KIND = "wheel"
SCREEN = "wheel_spin"
COOLDOWN = "discord_wheel"
UNAVAILABLE = mark("Игра сейчас недоступна.")
WON_LINE = mark("🎉 Выпало: {name}")
EMPTY_LINE = mark("😔 Пусто. В следующий раз повезёт!")
SENT_LINE = mark("📩 Видео придут вам в личные сообщения.")
DISCOUNT_LINE = mark("Действует 24 часа на любое количество обычных видео")
STREAK_LINE = mark("🔥 Бонус за серию дней: +{count}")
BALANCE_LINE = mark("Попыток на счёте: {count}")


async def wheel_pool(uow: Uow, user_id: int) -> tuple[Game, GameTier, Pool] | None:
    """The wheel and its first pool with something to win for this player, else None: the same
    choice play() makes without a tier, so the sectors shown are the ones it draws from."""
    game = await uow.games.game_by_kind(KIND)
    if game is None or not game.enabled:
        return None
    for tier in await uow.games.tiers(game.id, only_enabled=True):
        pool = await load_pool(uow, tier.id, user_id)
        if pool.worth_playing():
            return game, tier, pool
    return None


async def _screen(ctx: Ctx, tail: str, balance: int) -> Rendered:
    """The result screen; «Крутить ещё» only while a try is left."""
    hide = frozenset() if balance > 0 else frozenset({WHEEL_BUTTON})
    return await compose(ctx.uow, SCREEN, tail=tail, hide=hide)


def _result_lines(body: dict, names: list[str], target: int) -> str:
    lines = [wheel_frames.sector_lines(names, target, wheel_frames.WON), ""]
    if body["videos"] or body["won_tries"] or body["discount"]:
        lines.append(t(WON_LINE, name=body["product_name"]))
    else:
        lines.append(t(EMPTY_LINE))
    if body["videos"]:
        lines.append(t(SENT_LINE))
    if body["discount"]:
        lines.append(t(DISCOUNT_LINE))
    if body["streak_bonus"]:
        lines.append(t(STREAK_LINE, count=body["streak_bonus"]))
    lines.append(t(BALANCE_LINE, count=body["tries"]))
    return "\n".join(lines)


async def _play(ctx: Ctx, config: Settings, found: tuple[Game, GameTier, Pool]) -> Reply:
    game, tier, pool = found
    user_id = ctx.user.id  # a failed play rolls the session back and expires the user
    try:
        result = await play(
            ctx.uow,
            user_id,
            game.id,
            f"dc-{secrets.token_hex(8)}",
            local_now(config),
            tz=config.tz,
            tier_id=tier.id,
        )
    except NoTries:
        user = await ctx.uow.users.get(user_id)
        return await _screen(ctx, t(NO_TRIES), user.tries_balance if user else 0)
    except Refusal as error:
        return Notice(str(error))
    body = await play_json(ctx.uow, result)
    names = [label_of(p) for p in pool.drawable]
    ids = [p.id for p in pool.drawable]
    if body["prize_id"] not in ids:  # the archive shrank since the pool was read
        ids.append(body["prize_id"])
        names.append(body["product_name"])
    target = ids.index(body["prize_id"])
    final = await _screen(ctx, _result_lines(body, names, target), body["tries"])
    return Spin(
        wheel_frames.frames(names, target),
        final,
        wheel_frames.PAUSE,
        user_id,
        None if result.replayed else result.order_id,
    )


@dview(KIND)
async def wheel_view(ctx: Ctx) -> Reply:
    """One try. A second press in a moment is refused before it touches the balance; the play
    itself is one transaction under the shop's locks, so a race cannot spend two tries on one."""
    found = await wheel_pool(ctx.uow, ctx.user.id)
    if ctx.config is None or found is None:
        return Notice(t(UNAVAILABLE))
    try:
        cooldown(COOLDOWN, ctx.user.id)
    except Refusal as error:
        return Notice(str(error))
    return await _play(ctx, ctx.config, found)
