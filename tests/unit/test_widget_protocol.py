"""The language of the video card and the bot: strict requests, answers that always fit."""

import json

import pytest

from shop_bot.services.widgets.protocol import ANSWER_LIMIT, Command, answer, parse, refuse


@pytest.mark.parametrize(
    ("data", "command"),
    [
        ("v1:g:12", Command("g", rev=12)),
        ("v1:s:3:10", Command("s", rev=3, count=10)),
        ("v1:c:7:5:400:abcd1234", Command("c", rev=7, count=5, total=400, nonce="abcd1234")),
        ("v1:f:7:5:abcd1234", Command("f", rev=7, count=5, nonce="abcd1234")),
        ("v1:o", Command("o")),
        ("v1:m", Command("m")),
        ("v1:n", Command("n")),
    ],
)
def test_every_command_of_the_grammar_is_read(data: str, command: Command) -> None:
    assert parse(data) == command


@pytest.mark.parametrize(
    "data",
    [
        "",
        "v1",
        "v2:g:1",
        "v1:g",
        "v1:g:1:2",
        "v1:s:1",
        "v1:c:1:5:400",
        "v1:c:1:5:400:ab",  # a nonce is 4 to 12 characters
        "v1:c:1:5:400:" + "a" * 13,
        "v1:c:1:5:400:ABCD1234",
        "v1:f:1:5:abc-1234",
        "v1:o:1",
        "v1:g:" + "1" * 10,
        "v1:g:1\n",
        "v1:g:\u0661",  # an Arabic digit is not a digit here
        "v1:g:1" + "x" * 80,  # longer than 64 bytes
    ],
)
def test_anything_else_is_not_a_command(data: str) -> None:
    assert parse(data) is None


def test_a_state_goes_in_an_envelope_with_its_code_only_when_it_is_not_plain_ok() -> None:
    assert json.loads(answer({"r": 3, "s": "sel"})) == {"v": 1, "r": 3, "s": "sel"}
    assert json.loads(answer({"r": 3, "s": "sel"}, "stale"))["code"] == "stale"
    assert refuse("closed") == '{"v":1,"code":"closed"}'


def test_an_answer_that_is_too_long_loses_its_text_and_its_link_before_anything_else() -> None:
    state = {
        "r": 1,
        "s": "inv",
        "n": 5,
        "t": 400,
        "u": "https://t.me/$" + "x" * 900,
        "m": "y" * 900,
    }
    text = answer(state)
    assert len(text.encode()) <= ANSWER_LIMIT
    body = json.loads(text)
    assert (body["s"], body["n"], body["t"]) == ("inv", 5, 400)  # the price and the count stay
    assert "u" not in body and "m" not in body


def test_an_answer_that_cannot_be_made_short_is_a_retry_not_a_cut_text() -> None:
    assert json.loads(answer({"r": 1, "s": "sel", "pc": "z" * 2000})) == {"v": 1, "code": "retry"}


def test_an_answer_keeps_non_latin_text_readable() -> None:
    assert "Ничего" in answer({"r": 1, "s": "err", "m": "Ничего не списано"})
