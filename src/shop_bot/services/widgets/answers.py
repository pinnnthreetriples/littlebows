"""The envelope of an answer to a widget query: {"v":1,"code":"..."} for a refusal or failure."""

ANSWER_LIMIT_BYTES = 1024  # an answer to a widget query is at most this long

FORBIDDEN = "forbidden"  # the user is blocked
UNAVAILABLE = "unavailable"  # nobody handles the query
FAILED = "failed"  # the handler broke, was too slow or gave too long an answer
UNSUPPORTED = "unsupported"  # a query kind the shop does not take (sign_data, sent_transaction)


def code_answer(code: str) -> str:
    """The answer that carries only a code."""
    return f'{{"v":1,"code":"{code}"}}'
