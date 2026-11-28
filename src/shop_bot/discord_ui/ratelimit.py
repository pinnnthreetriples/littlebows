"""What Discord's 429 answers say."""

import discord


def retry_after(error: discord.HTTPException) -> float:
    """Seconds Discord asks to wait before the next try."""
    try:
        return float(error.response.headers.get("Retry-After") or 1.0)
    except (AttributeError, TypeError, ValueError):
        return 1.0
