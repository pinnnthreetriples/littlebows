"""The limits' memory: many addresses cost each try the same, the oldest are forgotten first,
and an IPv6 visitor is its /64 (one machine easily has all of it)."""

import ipaddress
from collections import OrderedDict
from collections.abc import Iterator

from shop_bot.webchat import auth
from shop_bot.webchat.auth import WINDOW, Attempts

MANY = 1_000_000  # no limit of everyone in the way


class _Counted(OrderedDict):
    """The remembered keys, counting how many of them a try looks at."""

    touched = 0

    def __iter__(self) -> Iterator:
        for key in super().__iter__():
            self.touched += 1
            yield key

    def items(self) -> Iterator:
        for pair in super().items():
            self.touched += 1
            yield pair


def _address(n: int) -> str:
    return str(ipaddress.IPv4Address(0x0A000000 + n))


def test_many_addresses_cost_each_try_the_same_and_are_capped() -> None:
    tries = Attempts(per_address=5, overall=MANY)
    for n in range(30_000):
        assert tries.mine(_address(n), now=n / 100)
    assert len(tries._seen) <= auth.MAX_KEYS
    counted = _Counted(tries._seen)
    tries._seen = counted
    for n in range(100):
        assert tries.mine(f"11.0.0.{n}", now=300 + n / 100)
    assert counted.touched <= 100 * 3  # a few keys a try, not all of them


def test_quiet_addresses_are_forgotten_and_a_busy_one_is_kept() -> None:
    tries = Attempts(per_address=3, overall=MANY)
    for _ in range(3):
        assert tries.mine("10.9.9.9", now=0)
    for n in range(1000):
        assert tries.mine(_address(n), now=1)
    assert not tries.mine("10.9.9.9", now=2)  # still remembered among the many
    assert tries.mine("10.1.1.1", now=WINDOW + 10)
    assert len(tries._seen) == 1  # the rest went quiet a window ago


def test_one_ipv6_slash_64_is_one_address() -> None:
    tries = Attempts(per_address=2, overall=MANY)
    assert tries.mine("2001:db8::1") and tries.mine("2001:db8::ffff:2")
    assert not tries.mine("2001:db8::3")
    assert tries.mine("2001:db8:0:1::1")
    assert tries.mine("10.0.0.1") and tries.mine("10.0.0.1")
    assert not tries.mine("10.0.0.1") and tries.mine("10.0.0.2")
