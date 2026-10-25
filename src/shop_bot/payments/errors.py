class PaymentError(Exception):
    """A payment provider is unreachable or answered with an error."""


class BadReply(PaymentError):
    """The provider answered, but not in the expected shape: only this request is affected."""
