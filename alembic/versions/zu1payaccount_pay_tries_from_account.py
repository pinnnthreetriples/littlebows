"""The tries of the games are paid for from the player's account of won stars too, the first of the three
ways: «Со счёта», CryptoBot, Telegram Stars (services/games/tries_for_stars.py, pay_screen.py).

ADDS: to `users` how many of the bought tries came from the account and the stars paid for them
(`account_tries`, `account_stars`), and to `reel_spins` the share of the try a spin took (`returned`);
all 0 for what was before. The index `ix_reel_spins_fund` is made again with `returned` in it.

The tries get a payment screen of their own, «pay_tries»: a copy of the owner's «pay» as it is now, his
texts, picture and buttons included, with «Оплатить со счёта» above the first way to pay and CryptoBot
before Telegram Stars where they stood the other way round. «pay» itself, the screen of every other
thing sold, is not touched. A database without it gets both screens from the start-up seed.

The downgrade takes the columns, the screen and the one of the confirmation («pay_account») away.
"""

import sqlalchemy as sa
from alembic import op

revision = "zu1payaccount"
down_revision = "zu1chesttaken"
branch_labels = None
depends_on = None

FUND, FUND_COLUMNS = "ix_reel_spins_fund", ["source", "admin", "kind", "amount", "cost"]
SCREEN, CONFIRM, TITLE = "pay_tries", "pay_account", "Оплата попыток"
ACCOUNT, TEXT = "sys:pay_account", "💰 Оплатить со счёта"
STARS, CRYPTO = "sys:pay_stars", "sys:pay_crypto"
COPIED = "text, entities, texts, photo_file_id, media_kind, media_spoiler, media_caption_above"
BUTTON = "text, texts, action, style, icon_emoji_id, visible"
ADD = (
    'INSERT INTO buttons (screen_id, "row", pos, text, texts, action, style, visible) '
    "VALUES (:s, :row, 0, :text, '{}', :action, 'success', 1)"
)


def _screen(bind: sa.Connection, key: str) -> int | None:
    return bind.execute(sa.text('SELECT id FROM screens WHERE "key" = :k'), {"k": key}).scalar()


def _first(bind: sa.Connection, screen: int, action: str) -> sa.Row | None:
    """The button's place on the screen: (id, row, pos)."""
    found = 'SELECT id, "row", pos FROM buttons WHERE screen_id = :s AND action = :a ORDER BY "row", pos'
    return bind.execute(sa.text(found), {"s": screen, "a": action}).first()


def _crypto_first(bind: sa.Connection, screen: int) -> None:
    """The two ways change places when Telegram Stars stand first."""
    stars, crypto = _first(bind, screen, STARS), _first(bind, screen, CRYPTO)
    if stars is None or crypto is None or tuple(crypto[1:]) < tuple(stars[1:]):
        return
    for button, place in ((stars, crypto), (crypto, stars)):
        bind.execute(
            sa.text('UPDATE buttons SET "row" = :row, pos = :pos WHERE id = :id'),
            {"id": button[0], "row": place[1], "pos": place[2]},
        )


def _account_on_top(bind: sa.Connection, screen: int) -> None:
    ways = [_first(bind, screen, action) for action in (STARS, CRYPTO)]
    row = min((way[1] for way in ways if way is not None), default=0)
    at = {"s": screen, "row": row}
    down = 'UPDATE buttons SET "row" = "row" + 1 WHERE screen_id = :s AND "row" >= :row'
    bind.execute(sa.text(down), at)
    bind.execute(sa.text(ADD), {**at, "text": TEXT, "action": ACCOUNT})


def _add_screen(bind: sa.Connection) -> None:
    pay = _screen(bind, "pay")
    if pay is None or _screen(bind, SCREEN) is not None:
        return
    copy = f'INSERT INTO screens ("key", title, {COPIED}) SELECT :k, :t, {COPIED} FROM screens WHERE id = :pay'  # noqa: S608 - only fixed column names, all values are bound
    bind.execute(sa.text(copy), {"k": SCREEN, "t": TITLE, "pay": pay})
    screen = _screen(bind, SCREEN)
    if screen is None:
        return
    buttons = f'INSERT INTO buttons (screen_id, "row", pos, {BUTTON}) SELECT :s, "row", pos, {BUTTON} FROM buttons WHERE screen_id = :pay'  # noqa: S608 - only fixed column names, all values are bound
    bind.execute(sa.text(buttons), {"s": screen, "pay": pay})
    _crypto_first(bind, screen)
    _account_on_top(bind, screen)


def _fund_index(*more: str) -> None:
    op.drop_index(FUND, table_name="reel_spins")
    op.create_index(FUND, "reel_spins", [*FUND_COLUMNS, *more])


def upgrade() -> None:
    for table, name in (
        ("users", "account_tries"),
        ("users", "account_stars"),
        ("reel_spins", "returned"),
    ):
        op.add_column(table, sa.Column(name, sa.Integer(), server_default="0", nullable=False))
    _fund_index("returned")
    _add_screen(op.get_bind())


def downgrade() -> None:
    bind = op.get_bind()
    for key in (SCREEN, CONFIRM):
        screen = _screen(bind, key)
        if screen is not None:
            for sql in (
                "DELETE FROM buttons WHERE screen_id = :s",
                "DELETE FROM screen_versions WHERE screen_id = :s",
                "DELETE FROM screens WHERE id = :s",
            ):
                bind.execute(sa.text(sql), {"s": screen})
    _fund_index()
    op.drop_column("reel_spins", "returned")
    op.drop_column("users", "account_stars")
    op.drop_column("users", "account_tries")
