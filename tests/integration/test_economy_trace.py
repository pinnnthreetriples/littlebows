"""Long paths through the same rules, including retries after a refund."""

from random import Random

from tests.integration.economy_db import database
from tests.integration.test_economy_invariants import Economy


def repeat(machine: Economy) -> None:
    machine.retry(-1)
    machine.retry_was_inert()


def test_gears_and_refund_after_a_partial_payout(db_templates):
    """A fixed trace for long paths that an arbitrary 20-step run need not visit."""
    with database(db_templates[1]) as shop:
        machine = Economy(shop)
        rng = Random(2)  # noqa: S311 - reproducible prize draws for this trace
        try:
            machine.reinvest(10)
            repeat(machine)
            machine.reinvestment_is_not_a_deposit()
            machine.buy(10, "stars")
            sources = []
            for _ in range(7):
                machine.reels(rng, 8)
                sources.append(machine.last_source)
                repeat(machine)
                machine.money_and_journals()
            assert sources == ["free", "bonus"] + ["bought"] * 5
            assert machine.db.execute("SELECT count(*) FROM reel_spins WHERE gears=8").fetchone()[0]
            assert machine.big_draws
            machine.request_payout()
            repeat(machine)
            machine.decide(0, True)
            machine.play_pool("mines", rng)
            repeat(machine)
            machine.sell(0)
            machine.use_key(rng)
            repeat(machine)
            machine.money_and_journals()
            machine.request_payout()
            assert machine.pending()
            machine.refund(0)
            repeat(machine)
            machine.withdrawals_at_creation()
            machine.decide(0, True)
            machine.decide(0, False)
            machine.money_and_journals()
            machine.request_payout()
            machine.buy(5, "cryptobot")
            machine.play_pool("wheel", rng)
            machine.money_and_journals()
            machine.withdrawals_at_creation()
        finally:
            machine.teardown()
