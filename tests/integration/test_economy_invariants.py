"""Exercise the economic services in arbitrary order, including retries after later transactions."""

from datetime import UTC
from functools import partial

import pytest
from hypothesis import settings
from hypothesis import strategies as st
from hypothesis.stateful import (
    RuleBasedStateMachine,
    invariant,
    precondition,
    rule,
    run_state_machine_as_test,
)

from shop_bot.repos.uow import Uow
from shop_bot.services.games import antifraud, deck, play, room, tries, tries_for_stars, withdraw
from shop_bot.services.games.reels import fund, gears, spin
from shop_bot.services.payables import own_price
from shop_bot.services.stars_refund import stars_refunded
from tests.integration.economy_db import (
    BIG,
    MINIMUM,
    NOW,
    SECTORS,
    TOP,
    WAGER,
    check_ledgers,
    database,
    game_session,
    purchase,
    snapshot,
)
from tests.reels_setup import USER
from tests.unit.stars_fakes import CONFIG, recording_bot

PACKS = st.sampled_from(tuple(tries.PACKS))
INDEX = st.integers(0, 20)
RNG = st.randoms(use_true_random=True)


class Economy(RuleBasedStateMachine):
    def __init__(self, shop):
        super().__init__()
        conn, base, loop, self.games = shop
        self.db = conn.connection.driver_connection
        base.backup(self.db)
        self.u = Uow(game_session(conn))
        self.run = loop.run
        self.bot = recording_bot()
        self.receipts = []
        self.retries = []
        self.deposited = 0
        self.held = set()
        self.gates = {}
        self.denied = None
        self.big_draws = []
        self.serial = 0
        self.account_before = None
        self.decks = []
        self.before_retry = None
        self.raw = self.run(fund.raw(self.u))
        self.recheck_activity = False
        self.recheck_fund = False
        self.act = self.run(self.u.antifraud.activity(USER))

    def teardown(self):
        self.run(self.u.session.close())
        self.run(self.bot.session.close())

    def request(self):
        self.serial += 1
        return f"trace-{self.serial}"

    def can_play(self):
        return bool(
            self.db.execute(
                """SELECT game_tries+bonus_tries>0 OR NOT EXISTS
            (SELECT 1 FROM game_plays WHERE free=1) FROM users WHERE id=?""",
                (USER,),
            ).fetchone()[0]
        )

    def pending(self):
        return [
            i for (i,) in self.db.execute("SELECT id FROM payouts WHERE status='new' ORDER BY id")
        ]

    @rule(n=PACKS, method=st.sampled_from(("stars", "cryptobot")))
    def buy(self, n, method):
        stars, refund = self.run(purchase(self.u, n, method))
        self.deposited += stars
        self.recheck_activity = True
        if refund:
            self.receipts.append(refund)

    def balance(self):
        return self.db.execute("SELECT game_stars_out FROM users WHERE id=?", (USER,)).fetchone()[0]

    @precondition(lambda self: self.balance() >= 25)
    @rule(n=st.sampled_from((1, 5, 10)))
    def reinvest(self, n):
        balance = self.balance()
        price = own_price(self.run(tries.quote(self.u, n))).stars
        if price > balance:
            n, price = 1, 25
        call = partial(tries_for_stars.buy, self.u, USER, n, price, self.request(), pause=False)
        self.run(call())
        self.retries.append(call)
        self.account_before = self.act

    @invariant()
    def reinvestment_is_not_a_deposit(self):
        if self.account_before is None:
            return
        act = self.run(self.u.antifraud.activity(USER))
        assert act.wagered_stars == self.account_before.wagered_stars
        assert act.deposited_stars == self.account_before.deposited_stars
        self.account_before = None
        assert self.run(room.open_weights(self.u, USER, SECTORS)) == (
            [1, 1] if self.deposited >= TOP else [1, 0]
        )

    @precondition(can_play)
    @rule(rng=RNG, caught=st.integers(0, 8))
    def reels(self, rng, caught):
        offered = self.run(gears.open_round(self.u, USER))
        catch = gears.Catch(offered, caught) if offered and caught else None
        before = self.raw
        call = partial(spin.spin, self.u, USER, self.request(), NOW, rng, tz=UTC, catch=catch)
        result = self.run(call())
        self.retries.append(call)
        if result.kind == "stars" and result.amount >= BIG:
            self.big_draws.append((result.source, result.amount, before))
        self.last_source = result.source
        self.recheck_activity = self.recheck_fund = True

    @precondition(can_play)
    @rule(kind=st.sampled_from(("wheel", "mines")), rng=RNG)
    def play_pool(self, kind, rng):
        call = partial(
            play.play, self.u, USER, self.games[kind], self.request(), NOW, rng, tz=UTC, deck=True
        )
        result = self.run(call())
        self.retries.append(call)
        assert result.held and result.videos == 2
        self.recheck_activity = True
        self.decks.append(result)

    @precondition(lambda self: bool(self.decks))
    @rule(index=INDEX)
    def sell(self, index):
        result = self.decks.pop(index % len(self.decks))
        sold = [issue.id for issue, _ in self.run(self.u.deck.cards(result.order_id))]
        _, changed = self.run(deck.choose(self.u, USER, result.play_id, sold, NOW))
        assert changed and len(sold) == 2

    @precondition(
        lambda self: (
            self.db.execute("SELECT game_keys FROM users WHERE id=?", (USER,)).fetchone()[0] > 0
        )
    )
    @rule(rng=RNG)
    def use_key(self, rng):
        call = partial(room.spin, self.u, USER, self.request(), rng)
        result = self.run(call())
        self.retries.append(call)
        if self.deposited < TOP:
            assert result["stars"] <= 10

    def payout_state(self):
        before = self.db.execute(
            "SELECT coalesce(sum(amount),0) FROM payouts WHERE status!='rejected'"
        ).fetchone()[0]
        cap = self.act.wagered_stars // WAGER - before
        return self.balance(), cap, self.deposited

    # Once refused, try a fresh id when a gate input changes. Replays have their own rule.
    @precondition(lambda self: self.payout_state() != self.denied)
    @rule()
    def request_payout(self):
        request = self.request()
        balance, cap, deposit = self.payout_state()
        call = partial(withdraw.withdraw, self.u, self.bot, CONFIG, USER, request, NOW)
        if min(balance, cap) < MINIMUM or not deposit:
            self.denied = balance, cap, deposit
            with pytest.raises(
                (withdraw.BelowMin, antifraud.DepositRequired, antifraud.WagerRequired)
            ):
                self.run(call())
            return
        self.denied = None
        answer = self.run(call())
        assert answer["amount"] == min(balance, cap)
        self.gates[request] = (cap, self.deposited, answer["amount"])
        self.retries.append(call)

    @precondition(pending)
    @rule(index=INDEX, send=st.booleans())
    def decide(self, index, send):
        pending = self.pending()
        pid = pending[index % len(pending)]
        if send:
            assert self.run(self.u.wallet.claim_payout(pid, NOW)) == (pid not in self.held)
        else:
            assert self.run(self.u.wallet.reject_payout(pid, NOW, refund=True)) is not None
        self.run(self.u.commit())

    @precondition(lambda self: bool(self.receipts))
    @rule(index=INDEX)
    def refund(self, index):
        receipt = self.receipts.pop(index % len(self.receipts))
        self.held.update(self.pending())
        before = self.run(self.u.gifts.spent(USER))
        costs = list(self.db.execute("SELECT cost FROM reel_spins ORDER BY play_id DESC"))
        call = partial(stars_refunded, self.u, self.bot, CONFIG, receipt)
        self.run(call())
        self.deposited -= receipt.total_amount
        self.recheck_activity = self.recheck_fund = True
        self.retries.append(call)
        back = max(0, before - self.run(self.u.gifts.spent(USER)))
        expected = []
        for (cost,) in costs:
            taken = min(back, cost)
            expected.append((cost - taken,))
            back -= taken
        assert (
            list(self.db.execute("SELECT cost FROM reel_spins ORDER BY play_id DESC")) == expected
        )

    @precondition(lambda self: bool(self.retries))
    @rule(index=INDEX)
    def retry(self, index):
        self.before_retry = snapshot(self.db)
        call = self.retries[index % len(self.retries)]
        try:
            self.run(call())
        except withdraw.Rejected:
            assert self.db.execute(
                "SELECT status FROM payouts WHERE request_id=?", (call.args[4],)
            ).fetchone() == ("rejected",)

    @invariant()
    def retry_was_inert(self):
        if self.before_retry is not None:
            assert snapshot(self.db) == self.before_retry
            self.before_retry = None

    @invariant()
    def money_and_journals(self):
        # The services reread the entire history. Refresh after every action that
        # changes their inputs. Every step independently checks the SQLite journals.
        if self.recheck_activity:
            self.act = self.run(self.u.antifraud.activity(USER))
            self.recheck_activity = False
        if self.recheck_fund:
            self.raw = self.run(fund.raw(self.u))
            self.recheck_fund = False
        assert 0 <= self.act.wagered_stars <= self.act.deposited_stars == self.deposited
        assert check_ledgers(self.db) == self.raw
        for source, amount, before in self.big_draws:
            assert source == "bought" and amount <= before

    @invariant()
    def withdrawals_at_creation(self):
        payouts = list(self.db.execute("SELECT id,request_id,amount,status,held_at FROM payouts"))
        assert len(payouts) == len(self.gates)
        for pid, request, amount, status, held in payouts:
            cap, deposit, answer = self.gates[request]
            assert deposit > 0 and MINIMUM <= amount == answer <= cap
            if status == "new":
                assert (held is not None) == (pid in self.held)


def test_economy(db_templates):
    with database(db_templates[1]) as shop:
        run_state_machine_as_test(
            lambda: Economy(shop),
            settings=settings(
                max_examples=40, stateful_step_count=20, derandomize=True, deadline=None
            ),
        )
