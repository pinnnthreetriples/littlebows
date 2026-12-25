from shop_bot.handlers.context import Ctx, view
from shop_bot.handlers.user.closed import soon_screen
from shop_bot.handlers.user.pay import pay_screen
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import SysCb
from shop_bot.services.games import new_game, wallet
from shop_bot.services.games.pool import any_playable
from shop_bot.services.games.profile import profile_tail, withdrawal
from shop_bot.services.i18n import mark, t
from shop_bot.services.lifetime import utc_now
from shop_bot.services.menu_keys import menu_keyboard
from shop_bot.services.render import Rendered, Rows
from shop_bot.services.screens import compose, rebind

SOON = mark("Игры скоро появятся")
PACK = mark("⭐ {count}")
TRIES_BUTTON = "sys:tries"
PROFILE = "luck_profile"
TOPUP = "stars_topup"
TOPUP_BUTTON = "sys:stars_topup"
PLAY_BUTTON, WITHDRAW_BUTTON = "sys:luck_play", "sys:stars_withdraw"
WEB_PLAY, WEB_PLAY_BUTTON = "web_play", "sys:web_play"
PACKS_PER_ROW = 2


def _opens(rows: Rows, button: str, url: str) -> Rows:
    """The screen's own button `button` (its label, colour and icon the owner's) opens `url`."""
    return rebind(rows, SysCb(name=button.partition(":")[2]).pack(), callback=None, web_app=url)


async def profile(ctx: Ctx, game: str) -> Rendered:
    """The player's profile (services/games/profile.py) as a rich message: «Вывести» and
    «Играть» open the game; «Купить попытки» sells the packs here in the bot, and so does «Пополнить»
    with the stars while they are sold."""
    found = await withdrawal(ctx.uow, ctx.user_id)
    hidden = {WITHDRAW_BUTTON} if not found else set()
    if not await wallet.sold(ctx.uow):
        hidden.add(TOPUP_BUTTON)
    tail, entities = await profile_tail(ctx.uow, ctx.user_id, utc_now(), ctx.config.tz, found)
    rendered = await compose(
        ctx.uow,
        PROFILE,
        tail=tail,
        tail_entities=entities,
        hide=frozenset(hidden),
        admin=ctx.edit_mode,
    )
    rows = _opens(rendered.rows, PLAY_BUTTON, game)
    rendered.rows = _opens(rows, WITHDRAW_BUTTON, f"{game}?open=withdraw")
    return rendered


@view("games")
async def games(ctx: Ctx) -> Rendered:
    """The profile with «Играть» that opens the Mini App; without its address or a game there is
    none: «Игры скоро появятся». Closed to this person: «Идут технические работы»."""
    await ctx.uow.visits.mark(ctx.user_id, "games")
    url = ctx.config.webapp_url
    if not url or not await any_playable(ctx.uow, ctx.user_id):
        return await compose(
            ctx.uow,
            "games",
            tail=t(SOON),
            hide=frozenset({TRIES_BUTTON}),
            admin=ctx.edit_mode,
        )
    game = await new_game.games_url(ctx.uow, url, ctx.is_admin)
    if not game:
        return await soon_screen(ctx)
    return await profile(ctx, game)


@view(TOPUP)
async def topup_view(ctx: Ctx) -> Rendered:
    """«Пополнить»: the owner's packs of game stars, each to the common payment screen (Telegram
    Stars or CryptoBot, handlers/user/pay.py). None are sold while the game is closed;
    with the top-up closed an old button shows the profile."""
    if not await wallet.sold(ctx.uow):
        return await games(ctx)
    if not await new_game.games_url(ctx.uow, ctx.config.webapp_url, ctx.is_admin):
        return await soon_screen(ctx)
    buttons = [
        cb(t(PACK, count=count), SysCb(name="stars_pack", arg=count).pack(), style="primary")
        for count in await wallet.packs(ctx.uow)
    ]
    rows = [buttons[i : i + PACKS_PER_ROW] for i in range(0, len(buttons), PACKS_PER_ROW)]
    return await compose(ctx.uow, TOPUP, slots={"star_packs": rows}, admin=ctx.edit_mode)


@view(WEB_PLAY)
async def web_play_view(ctx: Ctx) -> Rendered:
    """Editable screen sent after /start play or /start play_web_... with a rich web_app button."""
    game = await new_game.games_url(ctx.uow, ctx.config.webapp_url, ctx.is_admin)
    if not game:
        return await soon_screen(ctx)
    rendered = await compose(ctx.uow, WEB_PLAY, admin=ctx.edit_mode)
    rendered.rows = _opens(rendered.rows, WEB_PLAY_BUTTON, game)
    rendered.reply_keyboard = await menu_keyboard(ctx.uow, ctx.is_admin)
    return rendered


@view("stars_pack")
async def pack_view(ctx: Ctx) -> Rendered:
    """`ctx.arg` is the number of stars: the common payment screen for that pack."""
    return await pay_screen(ctx, wallet.KEY, ctx.arg)
