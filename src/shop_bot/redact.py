"""Masks bot tokens in log records: aiohttp errors put the full Telegram URL, token included,
into their text, and any library may log such an error."""

import logging
import re

TOKEN = re.compile(
    r"bot\d+:[\w-]+|\d{6,}:[A-Za-z0-9_-]{30,}"
    r"|[A-Za-z0-9_-]{24,}\.[A-Za-z0-9_-]{6,}\.[A-Za-z0-9_-]{27,}"  # a Discord bot token
)
MASK = "<token hidden>"


def mask(text: str) -> str:
    return TOKEN.sub(MASK, text)


class RedactTokens(logging.Filter):
    """Installed on every handler: the message, its arguments and the traceback get masked."""

    def filter(self, record: logging.LogRecord) -> bool:
        record.msg = mask(record.getMessage())
        record.args = None
        if record.exc_info and not record.exc_text:
            record.exc_text = logging.Formatter().formatException(record.exc_info)
        if record.exc_text:
            record.exc_text = mask(record.exc_text)
        if record.stack_info:
            record.stack_info = mask(record.stack_info)
        return True
